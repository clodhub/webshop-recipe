import XCTest
@testable import Shop

final class LookTests: XCTestCase {
    func testTheLooksFontsAreInTheBundleAndRegisteredAtLaunch() throws {
        let files = ThemeTokens.current.fonts.flatMap(\.files).filter { $0.platforms.contains("apple") }
        for file in files {
            XCTAssertNotNil(Bundle.main.url(forResource: "clod-theme-assets/\(file.installed)", withExtension: nil), file.installed)
        }
        XCTAssertEqual(ThemeFonts.missing(), [], "Info.plist's UIAppFonts lists every font of the look")
    }
}
