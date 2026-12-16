import Foundation
import CryptoKit

// One of the shop API's operations as the generated types name it: its method and its path, with {parameters}.
protocol ShopOperation {
    var method: String { get }
    var path: String { get }
}

extension ShopHTTP.Operation: ShopOperation {}
extension ShopCatalogueHTTP.Operation: ShopOperation {}
extension OpeningHoursHTTP.Operation: ShopOperation {}
extension ReservationsHTTP.Operation: ShopOperation {}
extension EmailVerificationHTTP.Operation: ShopOperation {}
extension GiftCardsHTTP.Operation: ShopOperation {}
extension PromotionsHTTP.Operation: ShopOperation {}
extension PaymentsHTTP.Operation: ShopOperation {}
extension MemberPricingHTTP.Operation: ShopOperation {}
extension StaffAccessHTTP.Operation: ShopOperation {}

// What carries the requests: URLSession in the app, the API's fixtures in the unit tests.
protocol ShopTransport: Sendable {
    func send(_ request: URLRequest) async throws -> (Data, HTTPURLResponse)
}

struct SessionTransport: ShopTransport {
    func send(_ request: URLRequest) async throws -> (Data, HTTPURLResponse) {
        let (data, response) = try await URLSession.shared.data(for: request)
        guard let http = response as? HTTPURLResponse else { throw URLError(.badServerResponse) }
        return (data, http)
    }
}

// A refusal carries the server's code and its message in the shop's language, which is what the app shows, and the seconds
// its Retry-After asks the app to wait.
enum ShopError: Error, Equatable {
    case refused(status: Int, code: String, message: String, retryAfter: TimeInterval? = nil)
    case offline
    case unreadable

    var message: String {
        switch self {
        case .refused(_, _, let message, _): message
        case .offline: AppText.commonNoConnection
        case .unreadable: AppText.commonFailed
        }
    }

    var code: String? {
        if case .refused(_, let code, _, _) = self { return code }
        return nil
    }

    var status: Int? {
        if case .refused(let status, _, _, _) = self { return status }
        return nil
    }

    var retryAfter: TimeInterval? {
        if case .refused(_, _, _, let seconds) = self { return seconds }
        return nil
    }

    static func from(_ error: Error) -> ShopError {
        if let known = error as? ShopError { return known }
        if error is URLError { return .offline }
        return .unreadable
    }
}

// An answer, with its bytes as they came: the wallet keeps those as the item's snapshot.
struct Fetched<Answer> {
    let value: Answer
    let data: Data
    // Whether the answer is the copy kept on the device because the shop could not be reached.
    var offline = false

    var text: String { String(decoding: data, as: UTF8.self) }
}

// Answers kept on the device with their ETags, so the shop and the catalogue can be shown offline.
struct ResponseCache: Sendable {
    let directory: URL

    static func standard() -> ResponseCache {
        let base = FileManager.default.urls(for: .applicationSupportDirectory, in: .userDomainMask)[0]
        return ResponseCache(directory: base.appendingPathComponent("ShopAnswers", isDirectory: true))
    }

    func read(_ key: String) -> (etag: String?, body: Data)? {
        guard let body = try? Data(contentsOf: directory.appendingPathComponent("\(key).json")) else { return nil }
        let etag = try? String(contentsOf: directory.appendingPathComponent("\(key).etag"), encoding: .utf8)
        return (etag, body)
    }

    func write(_ key: String, etag: String?, body: Data) {
        try? FileManager.default.createDirectory(at: directory, withIntermediateDirectories: true)
        try? body.write(to: directory.appendingPathComponent("\(key).json"), options: .atomic)
        let tag = directory.appendingPathComponent("\(key).etag")
        if let etag { try? etag.write(to: tag, atomically: true, encoding: .utf8) } else { try? FileManager.default.removeItem(at: tag) }
    }
}

// The shop API v1 under the shop's address. Every request names the language the texts come back in.
final class ShopClient: @unchecked Sendable {
    private static let bookingLock = NSLock()
    private var bookingKeyName: String { "shop.booking-request." + address.absoluteString }

    func clearBookingRequest() {
        Self.bookingLock.lock()
        defer { Self.bookingLock.unlock() }
        UserDefaults.standard.removeObject(forKey: bookingKeyName)
    }

    private func bookingRequestKey(_ body: Data) -> String {
        Self.bookingLock.lock()
        defer { Self.bookingLock.unlock() }
        let fingerprint = SHA256.hash(data: body).map { String(format: "%02x", $0) }.joined()
        if let saved = UserDefaults.standard.dictionary(forKey: bookingKeyName),
           saved["fingerprint"] as? String == fingerprint, let key = saved["key"] as? String { return key }
        let key = UUID().uuidString
        UserDefaults.standard.set(["fingerprint": fingerprint, "key": key], forKey: bookingKeyName)
        return key
    }
    let address: URL
    let transport: ShopTransport
    let cache: ResponseCache?
    var language: String

    init(address: URL, transport: ShopTransport = SessionTransport(), cache: ResponseCache? = nil, language: String) {
        self.address = address
        self.transport = transport
        self.cache = cache
        self.language = language
    }

    func url(_ operation: ShopOperation, path parameters: [String: String] = [:], query: [String: String] = [:]) -> URL {
        var allowed = CharacterSet.urlPathAllowed
        allowed.remove(charactersIn: "/")
        var path = operation.path
        for (name, value) in parameters {
            path = path.replacingOccurrences(of: "{\(name)}", with: value.addingPercentEncoding(withAllowedCharacters: allowed) ?? value)
        }
        let root = address.absoluteString.hasSuffix("/") ? String(address.absoluteString.dropLast()) : address.absoluteString
        var components = URLComponents(string: root + "/api/v1" + path)!
        if !query.isEmpty {
            components.queryItems = query.sorted { $0.key < $1.key }.map { URLQueryItem(name: $0.key, value: $0.value) }
        }
        return components.url!
    }

    // A staff route's request carries the session's bearer token.
    func get<Answer: Decodable>(_ operation: ShopOperation, path: [String: String] = [:], query: [String: String] = [:], bearer: String? = nil,
                                as type: Answer.Type) async throws -> Fetched<Answer> {
        let request = makeRequest(operation, url(operation, path: path, query: query.merging(["language": language]) { given, _ in given }), bearer: bearer)
        return try await answer(to: request, as: type)
    }

    func send<Body: Encodable, Answer: Decodable>(_ operation: ShopOperation, path: [String: String] = [:], body: Body, bearer: String? = nil,
                                                  as type: Answer.Type) async throws -> Fetched<Answer> {
        var request = makeRequest(operation, url(operation, path: path), bearer: bearer)
        request.setValue("application/json", forHTTPHeaderField: "Content-Type")
        let encoder = JSONEncoder()
        encoder.outputFormatting = .sortedKeys
        request.httpBody = try encoder.encode(body)
        let booking = operation.method == "POST" && operation.path == "/bookings"
        if booking, let bytes = request.httpBody { request.setValue(bookingRequestKey(bytes), forHTTPHeaderField: "Idempotency-Key") }
        do { return try await answer(to: request, as: type) }
        catch {
            if booking, case .refused(let status, _, _, _) = ShopError.from(error), status < 500 { clearBookingRequest() }
            throw error
        }
    }

    // The app keeps no cookie of the shop's: staff sign in with a bearer token, and the device's mark goes in the sign-in's body.
    private func makeRequest(_ operation: ShopOperation, _ url: URL, bearer: String?) -> URLRequest {
        var request = URLRequest(url: url)
        request.httpMethod = operation.method
        request.httpShouldHandleCookies = false
        request.setValue("application/json", forHTTPHeaderField: "Accept")
        if let bearer { request.setValue("Bearer \(bearer)", forHTTPHeaderField: "Authorization") }
        return request
    }

    // A GET whose answer is kept on the device: sent with the kept copy's ETag, so the shop answers 304 when nothing changed,
    // and the kept copy stands in when the shop cannot be reached.
    func cached<Answer: Decodable>(_ operation: ShopOperation, query: [String: String] = [:], key: String,
                                   as type: Answer.Type) async throws -> Fetched<Answer> {
        let kept = cache?.read(key)
        var request = makeRequest(operation, url(operation, query: query.merging(["language": language]) { given, _ in given }), bearer: nil)
        request.cachePolicy = .reloadIgnoringLocalCacheData
        if let etag = kept?.etag { request.setValue(etag, forHTTPHeaderField: "If-None-Match") }
        let data: Data
        let response: HTTPURLResponse
        do {
            (data, response) = try await transport.send(request)
        } catch {
            guard let kept, let value = try? JSONDecoder().decode(type, from: kept.body) else { throw ShopError.from(error) }
            return Fetched(value: value, data: kept.body, offline: true)
        }
        if response.statusCode == 304, let kept {
            return Fetched(value: try decode(type, kept.body), data: kept.body)
        }
        let fetched = try check(data, response, as: type)
        cache?.write(key, etag: response.value(forHTTPHeaderField: "ETag"), body: data)
        return fetched
    }

    private func answer<Answer: Decodable>(to request: URLRequest, as type: Answer.Type) async throws -> Fetched<Answer> {
        let data: Data
        let response: HTTPURLResponse
        do {
            (data, response) = try await transport.send(request)
        } catch {
            throw ShopError.from(error)
        }
        return try check(data, response, as: type)
    }

    // Every document's refusal has one shape; a code the shop document does not name is kept as it came.
    private func check<Answer: Decodable>(_ data: Data, _ response: HTTPURLResponse, as type: Answer.Type) throws -> Fetched<Answer> {
        guard (200..<300).contains(response.statusCode) else {
            if let refusal = try? JSONDecoder().decode(ShopHTTP.ErrorAnswer.self, from: data) {
                throw ShopError.refused(status: response.statusCode, code: refusal.error.code.rawValue, message: refusal.error.message,
                                        retryAfter: response.value(forHTTPHeaderField: "Retry-After").flatMap(TimeInterval.init))
            }
            throw ShopError.unreadable
        }
        return Fetched(value: try decode(type, data), data: data)
    }

    private func decode<Answer: Decodable>(_ type: Answer.Type, _ data: Data) throws -> Answer {
        do {
            return try JSONDecoder().decode(type, from: data)
        } catch {
            throw ShopError.unreadable
        }
    }
}
