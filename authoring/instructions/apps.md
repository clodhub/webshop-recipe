# Publishing the apps

The apps are the shop's own. You publish them under your own developer accounts; ourapps.app builds, signs and uploads them with your keys.

Prices and rules below were read on Apple's, Stripe's and Google's pages on 26 November 2026; check them again before you start.

## Apple: iPhone, iPad, Mac and Apple TV

### Your own Apple Developer membership

Apple refuses an app made from a template unless the business whose app it is submits it (App Review Guideline 4.2.6). So the shop enrols itself, and its apps are published in its own team. Never publish them under an agency's or another business's team.

- **A business enrols as an organisation**, in its own legal name. Apple asks for:
  - a legal entity that can sign contracts (not a trade name or a branch);
  - its D-U-N-S Number, a nine-digit business number from Dun & Bradstreet (Apple's enrolment page lets you check for one or request it);
  - a public website on the shop's own domain, and a work email address on that domain;
  - an Account Holder who has the authority to sign for the shop.

  The App Store shows the organisation's name as the seller.
- **A sole trader may enrol as an individual**, under their own legal name. The App Store then shows that name as the seller.
- **The membership costs 99 US dollars a year**, shown in local currency when you enrol. Non-profit organisations, accredited schools and government bodies that meet Apple's conditions can ask it to waive the fee.

### ourapps.app

1. Sign in at https://ourapps.app with your own GitHub account.
2. Register the shop's repository and its bundle identifier, the answer `bundleId`.
3. Save your own App Store Connect API key, with the role App Manager or Admin.

ourapps.app then works in your team with that key:
- it makes the signing certificate, the App Store profile and the TestFlight group;
- it uploads each build;
- it takes the build to App Review.

The repository holds no Apple secrets.

### Apple Pay, once

Only when the shop is live and its apps take payments. Each shop needs its own Merchant ID in its own Apple team, and its own certificate from its own Stripe account. ourapps.app's Apple Pay card, on the app's page, does most of it; your App Store Connect key needs the **Admin** role for this.

1. **Get Stripe's certificate request.** In Stripe's Dashboard, open the iOS certificate settings (https://dashboard.stripe.com/settings/ios_certificates), choose **Add new application**, and download the certificate signing request. Use only Stripe's request, never one you made yourself.
2. **Use the Apple Pay card on ourapps.app:**
   - create a Merchant ID, such as `merchant.<your bundle identifier>`, or choose one you already have;
   - give it Stripe's request;
   - download the Payment Processing certificate it makes, and upload that to Stripe.
   The card then turns on Apple Pay for the App ID, and makes the iPhone, iPad and Mac App Store profiles again.
3. **Tick the Merchant ID at Apple, by hand.** In the Apple Developer site, on the App ID with the shop's bundle identifier, tick the Merchant ID under Apple Pay Payment Processing. The card links the page; Apple offers no way to do this for ourapps.app.
4. **Give the Merchant ID** as the answer `applePayMerchant`. The app's entitlements then name it, and the next build carries it.

When Apple's certificate nears its expiry, make a new one on the card from a new Stripe request; the card activates the renewed certificate.

Test the first Apple Pay payment on a real iPhone with a real card and Stripe's test keys. Stripe sees the test and charges nothing.

## Android

### The install file

ourapps.app gives your customers and staff a direct install file (an APK).
- **Keep the signing key safe for good.** Every version must be signed with the same key and keep the same application identifier, or Android refuses the update. Keep the key in your secret store under the names you gave as `androidSigning`.
- **First installs need a permission.** Each person allows installs from their browser once, and Google Play Protect may warn about an app it does not know. That is fine for staff, but it puts the public off.

### Google Play

For the public, publish the app on Google Play under your own Google Play developer account. ourapps.app's Google Play card, on the app's page, works with your own Google service account key, saved in ourapps.app's Settings:
- it sends the store listing, your contact details and the graphics;
- it sends each release to the track you choose (internal, closed, open or production), with release notes and an optional staged rollout;
- it follows Google's review, and shows "Get it on Google Play" on the install page once the app is in production.

Once, by hand (the card and ourapps.app's guide give each step):
1. **Google Cloud:** create a project, turn on the Google Play Android Developer API, and create a service account with a JSON key. Save the key in ourapps.app's Settings.
2. **Play Console:** create the app with the shop's application identifier, and invite the service account with permission to release to the testing tracks and production and to manage the store presence.
3. **The first bundle:** upload it in Play Console yourself; Google accepts uploads through its API only once the app has one.
4. **The signing key.** Once ourapps.app has released the app to Google Play, the direct download and the copy from Google Play carry one signature: phones update from either, and Google Pay in the app works in both.
   - The Android download is then Google Play's own signed copy, whichever key Google holds.
   - A release that is not on Google Play yet leaves the download at the last version that is.

   Choose which key Google signs with:
   - **Google's own key** (Play's default for a new app). Phones that installed the direct file before the first Google Play release carry another signature: they uninstall the app once and install it again, and customers then get their bookings and gift cards back in the app's wallet with their email address. The Google Play card shows Play's signing fingerprint, for Google Pay.
   - **Your key**, when phones that already have the direct file should not reinstall. On Play Console's **Play app signing** page, choose **Change key** and provide a copy of the key in `androidSigning`, before the first open test or production release. Then make a separate upload key for the bundles, as Google advises keeping the two apart.
5. **App content:** the privacy policy (the shop's own page, `<site address>/legal/privacy`), ads, app access, target audience, content rating and data safety.
6. **A new personal developer account** must first run a closed test with at least 12 testers for 14 days, then apply for production access.

**Bundles, until the release workflow builds them.** Google Play takes only an app bundle (`.aab`), and the release workflow does not build one yet, so upload each bundle in Play Console yourself. Build it for the same release in the app's `android` folder, with the four signing variables set to the upload key:

- `<PREFIX>_KEYSTORE` and `<PREFIX>_KEYSTORE_PASSWORD`;
- `<PREFIX>_KEY_ALIAS` and `<PREFIX>_KEY_PASSWORD`.

Then run:

`./gradlew bundleRelease -PversionName=<the release's version> -PversionCode=<the release workflow's run number>`

The bundle is `app/build/outputs/bundle/release/app-release.aab`. Using the run's number keeps the direct file and Google Play on one rising sequence of version codes.

### Google Pay

The Android app always takes cards in the app. Google Pay comes one of two ways:
- **Without Google's approval:** the app's "Other ways to pay" opens Stripe's payment page in the browser, which offers Google Pay. Stripe holds Google's registration for its own page, so you register nothing. The app shows the booking or the card once the payment is done.
- **In the app, after Google approves it:** this needs the app in your own Google Play Console. The Google Pay and Wallet Console lists only the apps of the Google account you sign in with, so use the same account for both, or invite the Play Console's owner or admin account under **Users** in the Google Pay and Wallet Console and sign in with it.

To get the approval, once:
1. Publish a release of the app on Google Play. A release on the internal testing track may be enough for the Google Pay and Wallet Console to list the app; if the app is not listed there, publish a closed or production release.
2. In the Google Pay and Wallet Console (https://pay.google.com/business/console), choose **Merchant**, complete the business profile, and accept the Google Pay terms.
3. Under **Google Pay API**, find the app and choose **Manage**.
4. Choose the integration type **Gateway**, upload screenshots of the app's test payment, and submit it for approval.
5. Once Google approves it, answer `googlePay` yes.

Google Pay in the app checks the signature of the copy that runs; either way in Google Play's step 4 gives the direct download the signature of the copy from Google Play.

Test Google Pay from a signed release build on a real Android device, with a real card in Google Wallet. The emulator cannot pay with Google Pay.
