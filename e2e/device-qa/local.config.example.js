'use strict';
/**
 * Machine-local device-QA defaults — copy this file to `local.config.js`
 * (gitignored, never committed) and fill in the real values for the Mac
 * running these flows. Neither value is a credential/secret, but they are
 * specific to one machine + one physical device pairing, so they don't
 * belong as portable defaults baked into the committed scripts.
 *
 * Both can still be overridden per-invocation via the DEVICE_UDID /
 * XCODE_ORG_ID environment variables without touching this file at all.
 */
module.exports = {
  /** The physical iPhone's UDID, as `xcrun xctrace list devices` reports it. */
  DEVICE_UDID: '00000000-000000000000000A',

  /** Apple Developer Team ID that signs both Vesture and WebDriverAgent
   *  (see plugins/with-development-team.js at the repo root — same team). */
  XCODE_ORG_ID: 'XXXXXXXXXX',
};
