#!/bin/sh
# The open test of the iPhone app: the group Public in TestFlight, its texts, the build it gets, Apple's review, the link.
#   ASC_KEY_ID=… ASC_ISSUER_ID=… sh app/phone/public-beta.sh [--do] [--now] [--contact-from-app-store] [--open]
# It only says what it would do, unless there is --do, and can be run again at any time: what is done already it leaves.
#   --now    not to wait until a day has passed since the last build was sent to review, for a serious fault
#   --contact-from-app-store   takes the contact for the review from the App Store version, without showing it
#   --open   opens a link again that was closed by hand
# For the first time, and to change them: BETA_FEEDBACK_EMAIL, which testers see, and BETA_CONTACT_FIRST_NAME,
# BETA_CONTACT_LAST_NAME, BETA_CONTACT_PHONE and BETA_CONTACT_EMAIL, which only Apple sees. The key is that of testflight.sh.
# autorelease.sh runs it with --auto.
set -eu
: "${ASC_KEY_ID:?}" "${ASC_ISSUER_ID:?}"
cd "$(dirname "$0")/../.."
cd app
exec go run ./phone/beta "$@"
