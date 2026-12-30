#if targetEnvironment(simulator) && PKV_SIMULATOR_SMOKE
    import CryptoKit
    import Foundation
    import UIKit
    import WebKit

    @MainActor
    enum ExternalViewSimulatorSmoke {
        private static let post = "#/post/fanbox/219917/12926610"
        private static let gallery = "https://www.w3.org/People/mimasa/test/imgformat/"
        private static let echo = "https://httpbin.org/headers"
        private static let readHeaders = """
        (() => {
          try {
            const payload = document.querySelector('pre')?.textContent ?? document.body.innerText;
            return Object.fromEntries(Object.entries(JSON.parse(payload).headers)
              .map(([key, value]) => [key.toLowerCase(), value]));
          } catch { return null; }
        })()
        """
        private static let samples = [
            ("w3c_home.png", "2b77bd4345f8db03932c3d002e0f52fa9e7989deb4e85a7c12f7f5f8c81cfe89"),
            ("w3c_home.jpg", "12be6cf1c26b883fa0395fc9dac0138bcb111ebb8e7b92add4cef096e1540ed2"),
        ]
        private struct Failure: Error, CustomStringConvertible {
            let description: String
            init(_ description: String) { self.description = description }
        }

        static func run(main: WKWebView, host: () -> UIViewController?) async {
            guard let documents = FileManager.default.urls(for: .documentDirectory, in: .userDomainMask).first else {
                return
            }
            var report: [String] = []
            do {
                try await check(main: main, host: host, documents: documents, report: &report)
                report.append("PASS: iOS Simulator external view regression")
            } catch {
                report.append("FAIL: \(error)")
            }
            let result = report.joined(separator: "\n") + "\n"
            try? result.write(
                to: documents.appendingPathComponent("external-view-smoke.txt"),
                atomically: true,
                encoding: .utf8
            )
        }

        private static func waitFor<T>(_ label: String, _ check: () async throws -> T?) async throws -> T {
            let deadline = Date().addingTimeInterval(35)
            while Date() < deadline {
                if let result = try await check() { return result }
                try await Task.sleep(nanoseconds: 200_000_000)
            }
            throw Failure("\(label): timed out")
        }

        private static func evaluate(_ webView: WKWebView, _ script: String) async throws -> Any? {
            try await withCheckedThrowingContinuation { continuation in
                webView.evaluateJavaScript(script) { value, error in
                    if let error { continuation.resume(throwing: error) }
                    else { continuation.resume(returning: value) }
                }
            }
        }

        private static func js(_ object: Any) throws -> String {
            let bytes = try JSONSerialization.data(withJSONObject: object, options: [.fragmentsAllowed])
            return String(decoding: bytes, as: UTF8.self)
        }

        private static func findWebView(_ view: UIView) -> WKWebView? {
            if let webView = view as? WKWebView { return webView }
            return view.subviews.lazy.compactMap { findWebView($0) }.first
        }

        private static func open(main: WKWebView, host: UIViewController, url: String) async throws -> (
            UINavigationController,
            WKWebView
        ) {
            _ = try await evaluate(main, """
            (() => {
              const link = document.createElement('a');
              link.href = \(try js(url));
              link.dataset.externalUrl = link.href;
              link.textContent = 'External save fixture';
              document.querySelector('.post-content').prepend(link);
              link.click();
            })()
            """)
            return try await waitFor("External WebView for \(URL(string: url)?.host ?? "fixture")") {
                guard let nav = host.presentedViewController as? UINavigationController,
                      let view = nav.topViewController?.viewIfLoaded,
                      let web = findWebView(view),
                      web.url?.absoluteString == url, !web.isLoading else { return nil }
                return (nav, web)
            }
        }

        private static func press(_ item: UIBarButtonItem?) throws {
            guard let item, let action = item.action,
                  UIApplication.shared.sendAction(action, to: item.target, from: item, for: nil) else {
                throw Failure("External toolbar control could not be pressed")
            }
        }

        private static func close(_ navigation: UINavigationController, host: UIViewController) async throws {
            try press(navigation.topViewController?.navigationItem.rightBarButtonItems?.first)
            _ = try await waitFor("Dismissed external WebView") { host.presentedViewController == nil ? true : nil }
        }

        private static func files(in directory: URL) -> Set<URL> {
            guard let entries = FileManager.default.enumerator(at: directory, includingPropertiesForKeys: nil) else {
                return []
            }
            return Set(entries.compactMap { $0 as? URL })
        }

        private static func checkFileHeaders(main: WKWebView, report: inout [String]) async throws {
            let samples = [
                ("https://www.fanbox.cc/posts/12926610", "https://www.fanbox.cc"),
                ("https://www.patreon.com/posts/123", "https://www.patreon.com"),
            ]
            for (referer, origin) in samples {
                guard var receiver = URLComponents(string: echo),
                      var proxy = URLComponents(string: "pkv://localhost/file") else {
                    throw Failure("Invalid file header fixture")
                }
                receiver.queryItems = [URLQueryItem(name: "pawchive-smoke", value: UUID().uuidString)]
                proxy.queryItems = [
                    URLQueryItem(name: "u", value: receiver.url?.absoluteString),
                    URLQueryItem(name: "r", value: referer),
                ]
                guard let url = proxy.url else { throw Failure("Invalid proxy request") }
                main.load(URLRequest(url: url))
                let headers: [String: String] = try await waitFor("File headers from receiver") {
                    guard main.url == url, !main.isLoading else { return nil }
                    return try await evaluate(main, readHeaders) as? [String: String]
                }
                guard headers["referer"] == referer, headers["origin"] == origin else {
                    throw Failure("File receiver saw unexpected Referer or Origin for \(origin)")
                }
                report.append("PASS: iOS file receiver saw the expected Referer and Origin for \(origin)")
            }
        }

        private static func check(
            main: WKWebView,
            host: () -> UIViewController?,
            documents: URL,
            report: inout [String]
        ) async throws {
            let presenter: UIViewController = try await waitFor("Main view controller") {
                guard let controller = host(), controller.viewIfLoaded?.window != nil else { return nil }
                return controller
            }
            _ = try await waitFor("App UI after age confirmation") {
                let ready = try? await evaluate(main, """
                (() => {
                  document.querySelector('.age-gate .btn-primary')?.click();
                  return Boolean(document.querySelector('.app'));
                })()
                """) as? Bool
                return ready == true ? true : nil
            }
            _ = try await evaluate(main, "location.hash = \(try js(post))")
            let title = try await waitFor("Source post") {
                try await evaluate(
                    main,
                    "document.querySelector('.post-content') && document.querySelector('.post-title')?.textContent"
                ) as? String
            }
            let (navigation, external) = try await open(main: main, host: presenter, url: gallery)
            let sources = samples.map { gallery + "img/" + $0.0 }
            _ = try await evaluate(external, """
            (() => {
              for (const src of \(try js(sources))) {
                const img = document.createElement('img');
                img.src = src;
                document.body.append(img);
              }
            })()
            """)
            let download = documents.appendingPathComponent("Downloads")
            let baseline = files(in: download)
            let history = """
            JSON.parse(localStorage.getItem('pawkemo-download-history') || '[]')
              .filter(row => row.source === 'external' && row.result === 'done' && row.saved === 1).length
            """
            let previousCount = try await evaluate(main, history) as? Int ?? 0
            for (index, (name, expected)) in samples.enumerated() {
                try press(
                    navigation.topViewController?.navigationItem.rightBarButtonItems?.first { $0.title == "画像を保存" }
                )
                _ = try await waitFor("Image picker") {
                    try await evaluate(external, "Boolean(window.__pawkemoPickerClose)") as? Bool == true ? true : nil
                }
                let selected = try await evaluate(external, """
                (() => {
                  const button = label => [...document.querySelectorAll('button')].find(b => b.textContent === label);
                  button('すべて解除')?.click();
                  const tile = [...document.querySelectorAll('button')].find(b => b.querySelector('img')?.src === \(try js(sources[index])));
                  if (!tile) return false;
                  tile.click();
                  const save = button('保存 (1)');
                  if (!save) return false;
                  save.click();
                  return true;
                })()
                """) as? Bool
                guard selected == true else { throw Failure("Could not select \(name)") }
                _ = try await waitFor("Successful external save in history") {
                    try await evaluate(main, history) as? Int == previousCount + index + 1 ? true : nil
                }
                let candidates = files(in: download).subtracting(baseline)
                guard let file = candidates.first(where: { $0.lastPathComponent.hasSuffix(name) }) else {
                    throw Failure("Missing saved file: \(name)")
                }
                let hash = SHA256.hash(data: try Data(contentsOf: file)).map { String(format: "%02x", $0) }.joined(
                )
                guard hash == expected, presenter.presentedViewController === navigation, external.url?.absoluteString == gallery else {
                    throw Failure("Saved image or original WebView did not match: \(name)")
                }
                report.append("PASS: iOS saved \(name) with the external WebView open")
            }
            try await close(navigation, host: presenter)
            let currentHash = try await evaluate(main, "location.hash") as? String
            let currentTitle = try await evaluate(main, "document.querySelector('.post-title')?.textContent") as? String
            guard currentHash == post, currentTitle == title else { throw Failure(
                "Original post was not restored"
            ) }
            report.append("PASS: iOS returned to the original post after Close")

            let (echoNavigation, receiver) = try await open(main: main, host: presenter, url: echo)
            let referer: String = try await waitFor("Initial Referer from receiver") {
                let received = try await evaluate(receiver, readHeaders) as? [String: String]
                return received?["referer"]
            }
            guard referer.hasPrefix("https://www.fanbox.cc/"), referer.hasSuffix("/posts/12926610") else {
                throw Failure("Receiver did not see the full FANBOX post Referer")
            }
            report.append("PASS: iOS sent the full FANBOX post Referer")
            try await close(echoNavigation, host: presenter)
            try await checkFileHeaders(main: main, report: &report)
        }
    }
#endif
