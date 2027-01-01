# Account creation and the Odds Arena welcome

New members receive a welcome in My account when their first authenticated request creates a local profile. They can reopen the guide at `/welcome`. The guide and Onfon welcome SMS share the OddsArena AI introduction, active plans and KSh prices, and the link to https://oddsarena.pro. Optional WhatsApp delivery uses a separate Meta template.

## Member access with Onfon Bulk SMS

Keep the [Onfon settings](README.md#configuration) in the backend environment. After sender approval, generate a separate secret with `python -c "import secrets; print(secrets.token_urlsafe(32))"` and save it as `ONFON_OTP_SECRET` in the private service settings. Restart the API. Use an approved test recipient before rollout. A message ID indicates gateway acceptance. Confirm delivery on the handset. Never publish an API key, secret or verification code.

Phone access is passwordless. The six-digit code lasts five minutes and allows five attempts. One verified number creates or reopens a member account. It cannot take over a Clerk identity or receive staff roles. The API uses a 12-hour HttpOnly session cookie. Serve the website and API on the same site using the configured proxy and set allowed origins. Keep Clerk for existing accounts, staff, email, Google and password recovery. SMS and WhatsApp delivery are separate.

## Allow email or phone in Clerk

Claim the development app using the Clerk CLI in the directory linked to the local instance. In [Clerk sign-up settings](https://clerk.com/docs/guides/configure/auth-strategies/sign-up-sign-in-options), allow either email or phone with a password. Enable email verification and SMS code verification at sign-up and allow both identifiers at sign-in. Avoid requiring an email on phone-only registrations. Enable intended countries such as Kenya in the SMS allowlist before testing real numbers. Review any SMS costs first.

Select **Use phone instead** in the Clerk form, choose a country code and enter the mobile number. The country picker defaults to the detected region. For a development instance, use [Clerk test numbers](https://clerk.com/docs/guides/development/testing/test-emails-and-phones) to verify the flow without texting real members.

### International registration

Email and Google registration work independently of SMS coverage. Check the **Settings** tab in [Clerk SMS](https://dashboard.clerk.com/~/customization/sms) for the target instance. The free development instance blocked Kenya and required an upgrade to expand coverage when tested. Review international SMS charges and abuse prevention before enabling all supported destinations.

The optional frontend setting `REACT_APP_SMS_REGIONS` supplies the region names displayed on the form, such as `the US and Canada`. It only changes the message. After expanding coverage, update or remove this value and restart the frontend. Clerk enforces the actual restrictions.

## Use WhatsApp without a business sender

With provider settings empty, members can select **Save to WhatsApp**, choose their own chat and tap Send. The link includes the guide text and prices. It contains no phone number, account identifier or credentials. The app does not send a notification in this mode.

## Enable a single business message

1. Connect a WhatsApp Business sender to the [Meta Cloud API](https://www.postman.com/meta/whatsapp-business-platform/request/o65u5m5/send-message-template-text). Check the [WhatsApp Business Messaging Policy](https://business.whatsapp.com/policy) for eligibility, permitted markets, age requirements and any prior permission required for sports prediction or gambling-related promotions. Leave automatic messages off until eligible.
2. Submit an English (US) marketing template named `odds_arena_welcome`. Use positional text parameters. The first contains the active plans and the second contains the HTTPS website origin without a trailing slash. Example body for review

> Welcome to Odds Arena! Your account is ready. Follow football, basketball and jackpot picks. We compare football statistics with market odds to select matches. When available, AI summaries explain the evidence and risks.
>
> Current plans • {{1}}.
>
> Check in daily for fresh picks at {{2}}/predictions and compare yesterday’s predictions with our published results. No result is guaranteed.

3. After approval, set these variables only on the backend service and restart it.

| Backend variable | Value |
| --- | --- |
| `PUBLIC_ORIGIN` | Trusted HTTPS website origin |
| `WHATSAPP_ACCESS_TOKEN` | Private token with WhatsApp messaging permission |
| `WHATSAPP_PHONE_NUMBER_ID` | Numeric sender phone number ID from Meta |
| `WHATSAPP_WELCOME_TEMPLATE` | Approved template name, such as `odds_arena_welcome` |
| `WHATSAPP_LANGUAGE` | Approved language code, defaults to `en_US` |

4. Verify the flow with an approved test recipient. For email sign-ups, add and verify a phone through the Clerk profile first. The member confirms they are at least 18 and opts in to one message. The server checks the verified phone against the Onfon member session or Clerk profile, reserves one event per user in `sms_log` and submits the approved template. It never schedules daily messages.

An accepted response means Meta returned a message ID. Actual delivery must be checked with Meta. Unknown outcomes, interrupted submissions and rejections do not automatically retry. Investigate the masked event and provider status before any manual intervention. The in-app welcome remains available.
