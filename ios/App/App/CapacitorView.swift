import SwiftUI
import Capacitor

public struct CapacitorView: UIViewControllerRepresentable {
    public func makeUIViewController(context: Context) -> CAPBridgeViewController {
        MainViewController() // adds the inbox for payments, see Payments.swift
    }

    public func updateUIViewController(_ vc: CAPBridgeViewController, context: Context) {}
}
