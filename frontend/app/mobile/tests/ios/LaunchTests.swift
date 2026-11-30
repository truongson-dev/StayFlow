import XCTest

final class LaunchTests: XCTestCase {
    private let app = XCUIApplication(bundleIdentifier: "com.diid.stayflow")

    override func setUpWithError() throws {
        continueAfterFailure = false
        app.launch()
        XCTAssertTrue(app.textFields["sign-in-email"].waitForExistence(timeout: 30))
    }

    override func tearDownWithError() throws {
        let attachment = XCTAttachment(screenshot: app.screenshot())
        attachment.lifetime = .keepAlways
        add(attachment)
        app.terminate()
    }

    func testNativeSignInFieldsAcceptInput() {
        let email = app.textFields["sign-in-email"]
        let password = app.secureTextFields["sign-in-password"]
        XCTAssertTrue(password.exists)
        email.tap()
        for character in "ci-ios@example.test" { email.typeText(String(character)) }
        XCTAssertEqual(email.value as? String, "ci-ios@example.test")
        password.tap()
        for character in "ci-input-only" { password.typeText(String(character)) }
        XCTAssertEqual((password.value as? String)?.count, "ci-input-only".count)
    }

    func testVietnameseLanguagePersistsAfterRelaunch() {
        selectLanguage("English")
        assertLoginTitle("Sign in")
        selectLanguage("Tiếng Việt")
        assertLoginTitle("Đăng nhập")
        app.terminate()
        app.launch()
        XCTAssertTrue(app.textFields["sign-in-email"].waitForExistence(timeout: 30))
        assertLoginTitle("Đăng nhập")
        XCTAssertTrue(app.descendants(matching: .any).matching(NSPredicate(format: "label == %@", "Tiếng Việt")).firstMatch.exists)
    }

    private func assertLoginTitle(_ text: String) {
        let title = app.staticTexts["sign-in-title"]
        XCTAssertTrue(title.waitForExistence(timeout: 10))
        let translated = XCTNSPredicateExpectation(predicate: NSPredicate(format: "label == %@", text), object: title)
        XCTAssertEqual(XCTWaiter.wait(for: [translated], timeout: 10), .completed)
    }

    private func selectLanguage(_ language: String) {
        let languages = NSPredicate(format: "label IN %@", ["Tiếng Việt", "English", "한국어"])
        let selector = app.descendants(matching: .any).matching(languages).firstMatch
        XCTAssertTrue(selector.waitForExistence(timeout: 10))
        selector.tap()
        let option = app.descendants(matching: .any).matching(NSPredicate(format: "label == %@", language)).firstMatch
        XCTAssertTrue(option.waitForExistence(timeout: 10))
        option.tap()
    }
}
