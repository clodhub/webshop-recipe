import XCTest

// What the UI tests share: the app pointed at a running shop, named by SHOP_URL (given to xcodebuild as TEST_RUNNER_SHOP_URL;
// else the app's own address), the shop's routes for what a test sets up, the tabs, typing, and screenshots, which go to the
// folder SCREENSHOTS (TEST_RUNNER_SCREENSHOTS) as well when it is set.
class ShopUITestCase: XCTestCase {
    let environment = ProcessInfo.processInfo.environment
    var app: XCUIApplication!

    var shopAddress: String { environment["SHOP_URL"] ?? "http://localhost:3150" }

    override func setUp() {
        continueAfterFailure = false
        app = XCUIApplication()
        if let shop = environment["SHOP_URL"] { app.launchArguments += ["-serverURL", shop] }
    }

    // A tab: in the tab bar at the foot of an iPhone's screen, at the top of an iPad's.
    func tab(_ name: String) -> XCUIElement {
        app.buttons.matching(NSPredicate(format: "label == %@", name)).firstMatch
    }

    // An element by what it reads, whatever its identifier.
    func labelled(_ label: String, _ type: XCUIElement.ElementType = .staticText) -> XCUIElement {
        app.descendants(matching: type).matching(NSPredicate(format: "label == %@", label)).firstMatch
    }

    func type(_ identifier: String, _ text: String) {
        let field = app.textFields[identifier]
        XCTAssertTrue(field.waitForExistence(timeout: 10), identifier)
        field.tap()
        field.typeText(text)
    }

    // Scrolls until the element is clear of an iPhone's tab bar.
    func reveal(_ element: XCUIElement) {
        let bar = app.tabBars.firstMatch
        for _ in 0..<8 where !element.isHittable || (bar.exists && element.frame.maxY > bar.frame.minY) { app.swipeUp() }
    }

    // A screen, as <device>-<name>.png, or staff-<device>-<rest>.png for a name that starts with staff-.
    func shot(_ name: String) {
        let screenshot = XCUIScreen.main.screenshot()
        let attachment = XCTAttachment(screenshot: screenshot)
        attachment.name = name
        attachment.lifetime = .keepAlways
        add(attachment)
        guard let folder = environment["SCREENSHOTS"] else { return }
        let device = UIDevice.current.userInterfaceIdiom == .pad ? "ipad" : "iphone"
        let file = name.hasPrefix("staff-") ? "staff-\(device)-\(name.dropFirst("staff-".count))" : "\(device)-\(name)"
        try? FileManager.default.createDirectory(atPath: folder, withIntermediateDirectories: true)
        try? screenshot.pngRepresentation.write(to: URL(fileURLWithPath: folder).appendingPathComponent("\(file).png"))
    }

    // One of the shop's JSON routes, as a test sets up what it needs: a change carries the shop's Origin, and the website's
    // owner cookie, once signInAsOwner has set it.
    @discardableResult
    func call(_ method: String, _ path: String, _ body: [String: Any]? = nil, bearer: String? = nil) throws -> [String: Any] {
        var request = URLRequest(url: URL(string: shopAddress + path)!)
        request.httpMethod = method
        request.setValue(shopAddress, forHTTPHeaderField: "Origin")
        if let bearer { request.setValue("Bearer \(bearer)", forHTTPHeaderField: "Authorization") }
        if let body {
            request.setValue("application/json", forHTTPHeaderField: "Content-Type")
            request.httpBody = try JSONSerialization.data(withJSONObject: body)
        }
        let (data, status) = try exchange(request)
        guard (200..<300).contains(status) else {
            throw NSError(domain: "ShopUITests", code: status, userInfo: [NSLocalizedDescriptionKey: "\(method) \(path): \(status) \(String(decoding: data, as: UTF8.self))"])
        }
        return (try? JSONSerialization.jsonObject(with: data)) as? [String: Any] ?? [:]
    }

    func signInAsOwner() throws {
        try call("POST", "/api/admin/login", ["role": "admin", "pin": environment["ADMIN_PIN"] ?? ""])
    }

    // The code in the newest email to the address, once it is not the one used before: the shop's outbox, read as the owner.
    func emailedCode(to email: String, after used: String? = nil) throws -> String {
        try signInAsOwner()
        for _ in 0..<20 {
            let outbox = try call("GET", "/api/admin/outbox")
            let messages = outbox["messages"] as? [[String: Any]] ?? []
            let subject = messages.first { ($0["to"] as? [String])?.contains(email) == true }?["subject"] as? String
            if let code = subject.map({ String($0.suffix(6)) }), code != used { return code }
            sleep(1)
        }
        throw NSError(domain: "ShopUITests", code: 1, userInfo: [NSLocalizedDescriptionKey: "no new code was emailed to \(email)"])
    }

    private func exchange(_ request: URLRequest) throws -> (Data, Int) {
        let done = DispatchSemaphore(value: 0)
        var result: Result<(Data, Int), Error> = .failure(URLError(.timedOut))
        URLSession.shared.dataTask(with: request) { data, response, error in
            if let data, let http = response as? HTTPURLResponse { result = .success((data, http.statusCode)) } else { result = .failure(error ?? URLError(.badServerResponse)) }
            done.signal()
        }.resume()
        _ = done.wait(timeout: .now() + 30)
        return try result.get()
    }
}
