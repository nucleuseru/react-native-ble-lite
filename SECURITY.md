# Security Policy

## Reporting a Vulnerability

If you discover a security vulnerability in `react-native-ble-lite` (cryptographic flaw, replay bypass, authentication issue, memory zeroization gap, or unsafe native handling), **please do not open a public GitHub issue**.

Instead, report it privately using one of the following:

- **GitHub Security Advisories**: https://github.com/nucleuseru/react-native-ble-lite/security/advisories/new
- **Email**: `nucleuserumagborie@gmail.com`

Please include:

- A clear description of the vulnerability and potential impact
- Affected platform(s) (Android, iOS, or JS layer) and version
- Steps to reproduce or a minimal proof of concept

You can expect an acknowledgment within 48 hours and updates as the issue is investigated and patched.

## Security Model & Scope

- **Pre-shared key (PSK) provisioning**: `react-native-ble-lite` assumes the 32-byte PSK is exchanged securely out-of-band (e.g., QR code, NFC, or authenticated backend). Key exchange itself is out of scope.
- **No forward secrecy**: Because communication is connectionless over BLE advertisements using a shared PSK, compromise of the PSK exposes past and future traffic on that channel. Rotate keys at the application layer as needed.
- **Metadata visibility**: The 16-bit Discovery Service UUID and packet timing/length (up to frame boundaries) are observable by passive BLE listeners.
- **Supported versions**: Security fixes are applied to the latest release on `main`.
