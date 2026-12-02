import Foundation
import UserNotifications
import XCTest
@testable import Shop

// Serves the shop API's fixtures (tests/fixtures/api/v1/<owner>/<route>.<case>.json, in the test bundle as v1/) to the
// requests that come, each queued answer to the first request with its method and path. Requests are recorded; one that
// no queued answer fits is recorded as unanswered and fails as if the shop could not be reached.
final class FixtureTransport: ShopTransport, @unchecked Sendable {
    struct Answer {
        let method: String
        let path: String
        let status: Int
        let body: Data
        var headers: [String: String] = [:]
    }

    private let lock = NSLock()
    private var queued: [Answer] = []
    private(set) var requests: [URLRequest] = []
    private(set) var unanswered: [String] = []

    static let root = Bundle(for: FixtureTransport.self).url(forResource: "v1", withExtension: nil)!

    // A fixture as an answer; path replaces the fixture's own when the test's ids differ.
    static func answer(_ name: String, path: String? = nil) throws -> Answer {
        let json = try JSONSerialization.jsonObject(with: Data(contentsOf: root.appendingPathComponent("\(name).json"))) as! [String: Any]
        let request = json["request"] as! [String: Any]
        let body = try json["answer"].map { try JSONSerialization.data(withJSONObject: $0, options: [.fragmentsAllowed]) } ?? Data()
        return Answer(method: request["method"] as! String, path: path ?? request["path"] as! String, status: json["status"] as! Int, body: body)
    }

    // A fixture's answer with some of its fields changed, for a case no fixture holds (NSNull for null).
    static func answer(_ name: String, path: String? = nil, changing changes: [String: Any]) throws -> Answer {
        let answer = try answer(name, path: path)
        var object = try JSONSerialization.jsonObject(with: answer.body) as! [String: Any]
        object.merge(changes) { _, changed in changed }
        return Answer(method: answer.method, path: answer.path, status: answer.status, body: try JSONSerialization.data(withJSONObject: object))
    }

    // The fixture's answer decoded, as a test's starting data.
    static func value<Value: Decodable>(_ name: String, as type: Value.Type) throws -> Value {
        try JSONDecoder().decode(type, from: answer(name).body)
    }

    func queue(_ names: String...) throws {
        for name in names { try queue(Self.answer(name)) }
    }

    func queue(_ answer: Answer) {
        lock.lock()
        defer { lock.unlock() }
        queued.append(answer)
    }

    var pending: Int {
        lock.lock()
        defer { lock.unlock() }
        return queued.count
    }

    func body(of index: Int) -> [String: Any] {
        lock.lock()
        defer { lock.unlock() }
        guard requests.indices.contains(index), let data = requests[index].httpBody else { return [:] }
        return (try? JSONSerialization.jsonObject(with: data)) as? [String: Any] ?? [:]
    }

    func send(_ request: URLRequest) async throws -> (Data, HTTPURLResponse) {
        try answer(request)
    }

    private func answer(_ request: URLRequest) throws -> (Data, HTTPURLResponse) {
        lock.lock()
        defer { lock.unlock() }
        requests.append(request)
        let url = request.url!
        let path = String(url.path.dropFirst("/api/v1".count))
        guard url.path.hasPrefix("/api/v1/"), let index = queued.firstIndex(where: { $0.method == request.httpMethod && $0.path == path }) else {
            unanswered.append("\(request.httpMethod ?? "") \(url.path)")
            throw URLError(.cannotConnectToHost)
        }
        let answer = queued.remove(at: index)
        let headers = ["Content-Type": "application/json"].merging(answer.headers) { _, given in given }
        return (answer.body, HTTPURLResponse(url: url, statusCode: answer.status, httpVersion: "HTTP/1.1", headerFields: headers)!)
    }
}

// The notification center as BookingReminders sees it, kept in memory. Like the system's, it may be called from several
// tasks at once.
final class FakeReminderCenter: ReminderCenter, @unchecked Sendable {
    private let lock = NSLock()
    private var state = (asked: 0, scheduled: [UNNotificationRequest](), removed: [String]())
    var allowed = true

    var asked: Int { lock.withLock { state.asked } }
    var scheduled: [UNNotificationRequest] { lock.withLock { state.scheduled } }
    var removed: [String] { lock.withLock { state.removed } }

    func requestAuthorization(options: UNAuthorizationOptions) async throws -> Bool {
        lock.withLock { state.asked += 1 }
        return allowed
    }

    func reminderAuthorization() async -> UNAuthorizationStatus { allowed ? .authorized : .denied }
    func pendingNotificationRequests() async -> [UNNotificationRequest] { scheduled }

    func add(_ request: UNNotificationRequest) async throws {
        lock.withLock {
            state.scheduled.removeAll { $0.identifier == request.identifier }
            state.scheduled.append(request)
        }
    }

    func removePendingNotificationRequests(withIdentifiers identifiers: [String]) {
        lock.withLock {
            state.removed += identifiers
            state.scheduled.removeAll { identifiers.contains($0.identifier) }
        }
    }

    func removeDeliveredNotifications(withIdentifiers identifiers: [String]) {}
}

// The payment sheet as the models see it: each presentation recorded and answered in turn (completed when nothing is
// scripted). A simulated payment it completes is paid through the shop, as the simulated sheet pays it.
@MainActor
final class FakeSheet: SheetPaying {
    var outcomes: [SheetPaymentOutcome] = []
    private(set) var requests: [SheetPaymentRequest] = []

    func present(_ request: SheetPaymentRequest) async -> SheetPaymentOutcome {
        requests.append(request)
        let outcome = outcomes.isEmpty ? .completed : outcomes.removeFirst()
        if outcome == .completed, case .simulated(_, let settle) = request, let refusal = await settle() { return .failed(refusal) }
        return outcome
    }
}

// What every model test starts from: the example shop, a client over the fixtures, an empty wallet in memory, reminders in a
// fake center and a fake payment sheet, on 26 November 2026 at 09:00 UTC.
@MainActor
class ShopTestCase: XCTestCase {
    var transport: FixtureTransport!
    var client: ShopClient!
    var center: FakeReminderCenter!
    var wallet: WalletModel!
    var shop: ShopHTTP.Shop!
    var sheet: FakeSheet!
    let now = ISO8601DateFormatter().date(from: "2026-11-26T09:00:00Z")!
    private var suite = ""

    override func setUp() async throws {
        Texts.language = "en"
        transport = FixtureTransport()
        client = ShopClient(address: URL(string: "https://www.example.com")!, transport: transport, language: "en")
        center = FakeReminderCenter()
        suite = "shop-tests-\(UUID().uuidString)"
        let defaults = UserDefaults(suiteName: suite)!
        wallet = WalletModel(wallet: CustomerWallet(storage: MemoryWalletStorage(), now: { [now] in now }), client: client,
                             reminders: ReminderScheduler(center: center, defaults: defaults))
        wallet.now = { [now] in now }
        wallet.shopName = "Example Shop"
        shop = try FixtureTransport.value("shop/shop-get.en", as: ShopHTTP.Shop.self)
        sheet = FakeSheet()
    }

    // The example shop gone live, with its publishable key.
    func liveShop() -> ShopHTTP.Shop {
        var live = shop!
        live.live = true
        live.payment.mode = .live
        live.payment.publishableKey = "pk_test_example"
        return live
    }

    override func tearDown() async throws {
        XCTAssertEqual(transport.unanswered, [], "requests no fixture answered")
        Texts.language = "en"
        UserDefaults().removePersistentDomain(forName: suite)
    }
}
