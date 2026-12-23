// Verdiento, © 2026 Uttam Muthukrishnan. All rights reserved.
// Two things only a Mac can check: Apple's own scanner reads the QR codes for bank transfers, and Apple's JavaScript
// engine understands payment messages with calc.js, as the iPhone app does while it is closed (ios/App/App/Payments.swift).
// Run with: swift tests/apple.swift
import CoreImage
import Foundation
import JavaScriptCore

func fail(_ why: String) -> Never { print("FAIL " + why); exit(1) }
let js = JSContext()!
js.exceptionHandler = { _, e in fail("script error: \(e!)") }
js.evaluateScript("globalThis.TextEncoder = class { encode(s) { return Array.from(unescape(encodeURIComponent(s)), (c) => c.charCodeAt(0)); } };")
for name in ["calc.js", "qr.js"] { js.evaluateScript(try! String(contentsOfFile: name, encoding: .utf8)) }

func scan(_ text: String) -> String? {
    let make = js.evaluateScript("(t) => PaydialQr.matrix(t)")!, rows = make.call(withArguments: [text])!.toArray() as! [[NSNumber]]
    let n = rows.count, scale = 8, side = (n + 8) * scale
    let g = CGContext(data: nil, width: side, height: side, bitsPerComponent: 8, bytesPerRow: 0, space: CGColorSpaceCreateDeviceGray(), bitmapInfo: 0)!
    g.setFillColor(gray: 1, alpha: 1); g.fill(CGRect(x: 0, y: 0, width: side, height: side)); g.setFillColor(gray: 0, alpha: 1)
    for y in 0..<n { for x in 0..<n where rows[y][x].boolValue { g.fill(CGRect(x: (x + 4) * scale, y: side - (y + 5) * scale, width: scale, height: scale)) } }
    let reader = CIDetector(ofType: CIDetectorTypeQRCode, context: nil, options: [CIDetectorAccuracy: CIDetectorAccuracyHigh])!
    return (reader.features(in: CIImage(cgImage: g.makeImage()!)).first as? CIQRCodeFeature)?.messageString
}
let transfer = js.evaluateScript("PaydialCalc.giro({ name: 'Jörg Müßig', iban: 'DE89370400440532013000', cents: 123456, text: 'Miete für Dezember, danke!' })")!.toString()!
for text in ["A", transfer, String(repeating: "Verdiento 2026. ", count: 9), String(repeating: "x", count: 331)] {
    guard let read = scan(text) else { fail("no code found for: \(text.prefix(30))") }
    if read != text { fail("read \(read.debugDescription), expected \(text.debugDescription)") }
}
print("ok   Apple's scanner reads the QR codes")

func notice(_ title: String, _ body: String) -> String {
    js.evaluateScript("(t, b) => { const r = PaydialCalc.readNotice({ title: t, body: b }); return r ? r.cents + '|' + r.name + '|' + r.refund : 'nothing'; }")!.call(withArguments: [title, body])!.toString()
}
for (title, body, want) in [("Kartenzahlung", "Sie haben 12,50 € bei REWE Markt bezahlt. Kontostand: 340,20 €", "-1250|REWE Markt|false"), ("Refund", "You received a refund of €39.90 from Zalando", "3990|Zalando|true"), ("Zahlung abgelehnt", "12,50 € bei REWE wurde abgelehnt", "nothing")] {
    let got = notice(title, body); if got != want { fail("\(body): got \(got), expected \(want)") }
}
print("ok   Apple's JavaScript engine understands payment messages")
