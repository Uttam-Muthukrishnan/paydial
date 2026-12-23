// Verdiento, © 2026 Uttam Muthukrishnan. All rights reserved.
// Payments as they happen. The Shortcuts app hands them over: Apple Pay taps through a Wallet automation,
// everything else through the messages of the user's own banking app. Verdiento never sees a card number or a bank sign-in.
// They wait here, on this iPhone only, until the app takes them into its encrypted store (see money.js, docs/PAYMENTS.md).
import AppIntents
import Capacitor
import JavaScriptCore
import UIKit
import UserNotifications

struct IncomingPayment: Codable {
    var id = UUID().uuidString
    var at = Date().timeIntervalSince1970 * 1000
    var via: String
    var amount: String?
    var merchant: String?
    var title: String?
    var text: String?
}

actor PaymentInbox {
    static let shared = PaymentInbox()
    static let arrived = Notification.Name("PaymentInboxArrived")

    /// What the app allows while it is closed. Names, amounts and the money left are only shown if the user switched that on.
    struct Rules: Codable { var active = false; var tell = false; var detail = false; var cents = 0; var account = false; var lang = "de"; var currency = "EUR" }
    struct Recent: Codable { var cents: Int; var via: String; var at: Double }
    struct State: Codable { var rules = Rules(); var payments: [IncomingPayment] = []; var recent: [Recent] = [] }

    private lazy var file: URL = {
        let folder = FileManager.default.urls(for: .applicationSupportDirectory, in: .userDomainMask)[0]
        try? FileManager.default.createDirectory(at: folder, withIntermediateDirectories: true)
        return folder.appendingPathComponent("payment-inbox.json")
    }()
    // The same rules as in the app: calc.js reads "12,50 €" and the messages of the banks.
    private lazy var reader: JavaScriptCore.JSValue? = { // Capacitor has a JSValue of its own
        guard let url = Bundle.main.url(forResource: "calc", withExtension: "js", subdirectory: "public"), let code = try? String(contentsOf: url, encoding: .utf8), let context = JSContext() else { return nil }
        context.evaluateScript(code)
        return context.objectForKeyedSubscript("PaydialCalc")
    }()

    private func load() -> State { (try? Data(contentsOf: file)).flatMap { try? JSONDecoder().decode(State.self, from: $0) } ?? State() }
    private func save(_ state: State) {
        guard let data = try? JSONEncoder().encode(state) else { return }
        // Readable after the first unlock, because payments also arrive while the screen is locked. Never part of a backup.
        try? data.write(to: file, options: [.atomic, .completeFileProtectionUntilFirstUserAuthentication])
        var url = file, values = URLResourceValues(); values.isExcludedFromBackup = true
        try? url.setResourceValues(values)
    }

    func waiting() -> [IncomingPayment] { load().payments }
    func done(_ id: String) { var state = load(); state.payments.removeAll { $0.id == id }; save(state) }
    func allow(_ rules: Rules) { var state = load(); state.rules = rules; save(state) }
    func clear() { try? FileManager.default.removeItem(at: file) }

    func add(_ payment: IncomingPayment) async {
        var state = load()
        guard state.rules.active, let read = understand(payment) else { return }
        let soon = payment.at - 600_000
        state.recent.removeAll { $0.at < soon }
        // Apple Pay and the bank both report the same payment: one message is enough.
        let twin = state.recent.contains { $0.cents == read.cents && $0.via != payment.via }
        state.recent.append(Recent(cents: read.cents, via: payment.via, at: payment.at))
        state.payments = Array((state.payments + [payment]).suffix(500))
        if !twin { state.rules.cents += read.cents }
        save(state)
        NotificationCenter.default.post(name: Self.arrived, object: nil)
        let open = await MainActor.run { UIApplication.shared.applicationState == .active }
        if state.rules.tell && !twin && !open { await tell(read, state.rules) }
    }

    private struct Read { var cents: Int; var name: String; var refund: Bool }
    private func understand(_ p: IncomingPayment) -> Read? {
        let input: [String: String] = p.via == "wallet" ? ["amount": p.amount ?? "", "merchant": p.merchant ?? ""] : ["title": p.title ?? "", "body": p.text ?? ""]
        guard let out = reader?.invokeMethod(p.via == "wallet" ? "readTap" : "readNotice", withArguments: [input]), out.isObject, let cents = out.forProperty("cents"), cents.isNumber else { return nil }
        return Read(cents: Int(cents.toInt32()), name: out.forProperty("name")?.toString() ?? "", refund: out.forProperty("refund")?.toBool() ?? false)
    }

    private func tell(_ p: Read, _ rules: Rules) async {
        let german = rules.lang == "de", content = UNMutableNotificationContent()
        if rules.detail {
            let format = NumberFormatter()
            format.numberStyle = .currency; format.currencyCode = rules.currency; format.locale = Locale(identifier: german ? "de_DE" : "en_GB")
            let money = { (cents: Int) in format.string(from: NSNumber(value: Double(cents) / 100)) ?? "" }
            let sum = money(abs(p.cents)), name = p.name.isEmpty ? (german ? "Zahlung" : "a payment") : p.name
            if p.refund { content.title = german ? "\(sum) zurück von \(name)" : "\(sum) back from \(name)" }
            else if p.cents > 0 { content.title = german ? "\(sum) von \(name) eingegangen" : "\(sum) arrived from \(name)" }
            else { content.title = german ? "\(sum) bei \(name)" : "\(sum) at \(name)" }
            let left = money(rules.cents)
            content.body = rules.account ? (german ? "Noch etwa \(left) auf dem Konto." : "About \(left) left in the account.") : (german ? "Diesen Monat bleiben \(left)." : "\(left) left this month.")
        } else {
            content.title = "Verdiento"
            content.body = german ? "Eine Zahlung wurde eingetragen." : "A payment was added."
        }
        content.sound = .default
        try? await UNUserNotificationCenter.current().add(UNNotificationRequest(identifier: UUID().uuidString, content: content, trigger: nil))
    }
}

/// For a Wallet automation in the Shortcuts app: runs on every tap with Apple Pay, also on the locked screen.
struct AddPaymentIntent: AppIntent {
    static var title: LocalizedStringResource = "Add a payment"
    static var description = IntentDescription("Adds a card payment to Verdiento. Made for the Wallet automation in Shortcuts.")
    static var openAppWhenRun = false
    static var authenticationPolicy: IntentAuthenticationPolicy = .alwaysAllowed
    @Parameter(title: "Amount") var amount: String
    @Parameter(title: "Merchant") var merchant: String?
    static var parameterSummary: some ParameterSummary { Summary("Add \(\.$amount) at \(\.$merchant)") }

    func perform() async throws -> some IntentResult {
        await PaymentInbox.shared.add(IncomingPayment(via: "wallet", amount: String(amount.prefix(60)), merchant: merchant.map { String($0.prefix(120)) }))
        return .result()
    }
}

/// For an automation that starts with a message of the banking app: online payments, refunds, money arriving.
struct AddBankNoticeIntent: AppIntent {
    static var title: LocalizedStringResource = "Add a bank notification"
    static var description = IntentDescription("Adds the payment, refund or money received that your banking app has just told you about. Anything else is ignored.")
    static var openAppWhenRun = false
    static var authenticationPolicy: IntentAuthenticationPolicy = .alwaysAllowed
    @Parameter(title: "Title") var heading: String?
    @Parameter(title: "Text") var text: String
    static var parameterSummary: some ParameterSummary { Summary("Add \(\.$heading) \(\.$text)") }

    func perform() async throws -> some IntentResult {
        await PaymentInbox.shared.add(IncomingPayment(via: "notice", title: heading.map { String($0.prefix(200)) }, text: String(text.prefix(500))))
        return .result()
    }
}

/// What the web part of the app uses to fetch the payments.
@objc(PaymentInboxPlugin)
public class PaymentInboxPlugin: CAPPlugin, CAPBridgedPlugin {
    public let identifier = "PaymentInboxPlugin"
    public let jsName = "PaymentInbox"
    public let pluginMethods: [CAPPluginMethod] = [
        CAPPluginMethod(name: "peek", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "done", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "setLeft", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "clear", returnType: CAPPluginReturnPromise)
    ]

    override public func load() { NotificationCenter.default.addObserver(self, selector: #selector(arrived), name: PaymentInbox.arrived, object: nil) }
    @objc private func arrived() { notifyListeners("payment", data: [:]) }

    @objc func peek(_ call: CAPPluginCall) {
        Task {
            let list = await PaymentInbox.shared.waiting().map { p -> [String: Any] in ["id": p.id, "at": p.at, "via": p.via, "amount": p.amount ?? "", "merchant": p.merchant ?? "", "title": p.title ?? "", "text": p.text ?? ""] }
            call.resolve(["payments": list])
        }
    }
    @objc func done(_ call: CAPPluginCall) {
        let id = call.getString("id") ?? ""
        Task { await PaymentInbox.shared.done(id); call.resolve() }
    }
    @objc func setLeft(_ call: CAPPluginCall) {
        let rules = PaymentInbox.Rules(active: true, tell: call.getBool("tell") ?? false, detail: call.getBool("detail") ?? false, cents: call.getInt("cents") ?? 0, account: call.getBool("account") ?? false, lang: call.getString("lang") ?? "de", currency: call.getString("currency") ?? "EUR")
        Task { await PaymentInbox.shared.allow(rules); call.resolve() }
    }
    /// After signing out: nothing is kept, and nothing is noted until someone signs in again.
    @objc func clear(_ call: CAPPluginCall) { Task { await PaymentInbox.shared.clear(); call.resolve() } }
}

final class MainViewController: CAPBridgeViewController {
    override func capacitorDidLoad() { bridge?.registerPluginInstance(PaymentInboxPlugin()) }
}
