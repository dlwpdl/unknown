import { CONTACT_EMAIL, type LegalDocument, type LegalDocumentSlug } from './legal-documents.ts';

// English edition shown when the app or web language is English. Same documents, same section order as the Korean edition.
export const LEGAL_DOCUMENTS_EN = {
  'child-safety': {
    title: 'Child Safety Standards',
    eyebrow: 'Gling Child Safety Standards',
    effectiveDate: 'September 21, 2026',
    summary: 'Gling prohibits child sexual abuse and exploitation (CSAE) and applies these standards across the entire service.',
    sections: [
      {
        title: 'Scope and Prohibited Conduct',
        paragraphs: [
          'Gling prohibits child sexual abuse and exploitation (CSAE). These standards apply to the entire service, including posts, comments, photos, profiles, meetups, and one-to-one and group conversations. A child means any person under 18 years of age, and these protections apply regardless of the minimum age for using the app.',
          'Gling does not permit the creation, posting, sharing, solicitation, or trading of child sexual abuse material (CSAM); content that sexualizes children; contact or enticement of a child for sexual purposes (grooming); extortion using sexual images or similar material; or sex trafficking, human trafficking, or any act that arranges or promotes them. These standards apply equally to real, synthetic, and AI-generated content.',
        ],
      },
      {
        title: 'How to Report',
        paragraphs: [
          'Use the in-app content or user reporting feature, or send child safety concerns to gling@ej-entertainment.com. Include the information needed to identify the post or user, the time of the incident, and the nature of the concern. Do not download suspected illegal images or videos, and do not attach or forward them by email. If anyone is in immediate danger, contact local emergency services first. In Canada, call 911.',
        ],
      },
      {
        title: 'Review and Enforcement',
        paragraphs: [
          'Gling runs server-side safety analysis on new posts, comments, and one-to-one and group conversations. Authorized administrators review reports and risk signals, and each access and action is logged. Child safety risks receive priority review. Gling blocks access to or removes violating content and restricts or suspends the accounts involved. An AI determination alone never finalizes a permanent sanction or a report to law enforcement.',
        ],
      },
      {
        title: 'Reporting to Authorities and Protection of Information',
        paragraphs: [
          'Designated staff review any suspected or confirmed incident of CSAM or child exploitation and report it to the competent law enforcement agency and any other required reporting body in accordance with applicable law. In Canada, depending on the incident, Gling uses the police and the appropriate Cybertip.ca reporting channel. Imminent danger is handled through emergency reporting procedures. Where the law requires a report before an incident is confirmed, Gling does not wait for confirmation.',
          'Gling treats restricting a user\'s access separately from preserving evidence as required by law. Relevant information is preserved under restricted access, only to the extent and for the period the law permits, and only the minimum information necessary is provided to authorized agencies. Gling does not disclose the personal information of reporters or victims.',
        ],
      },
      {
        title: 'Contact',
        paragraphs: [
          'Child safety inquiries: gling@ej-entertainment.com. Gling\'s operations contact reviews and responds to reports and to child safety inquiries from Google Play.',
        ],
      },
    ],
  },
  terms: {
    title: 'Terms of Use',
    eyebrow: 'Terms of Use',
    effectiveDate: 'November 16, 2026',
    summary: 'These Terms govern accounts, content, conversations, and safety operations on Gling, a Korean community service in Canada.',
    sections: [
      {
        title: '1. Acceptance of These Terms and the Service',
        paragraphs: [
          'Before you sign up or log in, Gling presents these Terms of Use and the community conduct standards and asks for your express agreement. Gling records the version of the Terms you accepted and the time of acceptance. The Privacy Policy is available for review, and consent to external AI safety processing is requested separately when you create your profile. If you do not agree, you may still browse public posts, but you may not use account features.',
          'Gling provides local posts, comments, reactions, one-to-one conversations, meetups, and an AI writing assistant (together, the "Service"). Features may change or be discontinued as the Service develops. By creating an account or using account features, you agree to be bound by these Terms.',
        ],
      },
      {
        title: '2. Accounts',
        bullets: [
          'You must be at least 13 years of age to create an account. The Service is not designed for children under 13.',
          'You log in with an Apple, Google, or Kakao account. Logging in confirms only that you have access to that external account. It does not verify your legal name, nationality, or age.',
          'You are responsible for activity on your account and for the security of your login method, and you must notify Gling promptly if you suspect unauthorized use or takeover of your account.',
          'You may not impersonate another person or repeatedly create accounts to evade enforcement action.',
        ],
      },
      {
        title: '3. Freedom of Expression and Conduct Standards',
        paragraphs: [
          'Political views, minority opinions, uncomfortable arguments, and criticism of Gling\'s operators are not, in themselves, grounds for restriction. Gling enforces its rules based on the concrete effect of conduct on other people and on the Service, not on viewpoint.',
          'Gling does not permit harmful content or abusive conduct that harasses or mistreats other users. The following conduct is prohibited. Gling may remove violating content and may restrict a violating user\'s access to the Service or suspend the account.',
        ],
        bullets: [
          'Illegal content, incitement to crime, credible threats of violence, or encouragement of self-harm',
          'Sexual exploitation of children or minors, non-consensual sexual content, or other exploitation',
          'Doxxing, stalking, intimidation, incitement of hatred, or repeated abuse or harassment',
          'Fraud, deceptive transactions, spam, repetitive advertising, or circumvention of posting limits',
          'Infringement of another person\'s privacy, copyright, trademark, or other rights',
          'Distributing malicious code, disrupting the Service, or gaining unauthorized access to accounts or systems, including scraping, crawling, or collecting data from the Service by automated means without Gling\'s written permission, and reverse engineering the app except where the law expressly permits it',
        ],
      },
      {
        title: '4. User Content',
        paragraphs: [
          'You retain your rights in the posts, comments, photos, meetup reviews, conduct ratings, and messages you submit ("User Content"). By submitting User Content, you grant Gling a worldwide, non-exclusive, royalty-free licence to host, store, reproduce, display, transmit, translate, format, and safety-review it, and otherwise to process it as needed to operate, provide, and improve the Service. Gling may extend this licence to its service providers solely for those purposes. The licence ends when you delete the User Content or your account, except for copies Gling must retain under the Privacy Policy and the account deletion notice.',
          'You represent that you have the rights needed to submit your User Content and to grant this licence. Public posts may be visible to people who are not logged in. Do not post personal information that should not be public or sensitive information about third parties.',
          'If you send Gling suggestions or feedback about the Service, Gling may use them without restriction or compensation to you.',
        ],
      },
      {
        title: '5. Safety Analysis and Administrator Review',
        paragraphs: [
          'All new posts, comments, meetup reviews, conduct ratings and appeals, one-to-one and group conversation messages, and the names and descriptions of saved folders that are visible to friends or built together with friends are subject to automated safety analysis for risk detection and prioritization. Authorized administrators may review posts, comments, user history, conversations, and messages whether or not they have been reported, and such access is logged. Conversations are not end-to-end encrypted.',
          'Before you create a profile, Gling explains what information is sent to OpenAI and why, and asks for your consent through a separate checkbox. If you request an AI draft, the photos you select are also sent to OpenAI.',
          'AI only assists in detecting risks and setting review priorities. Gling does not permanently suspend an account or contact law enforcement based on an AI determination alone. Content that poses an urgent risk may be hidden temporarily before human review.',
        ],
      },
      {
        title: '6. Reporting, Blocking, and Enforcement',
        paragraphs: [
          'You can report content and block other users in the app. Depending on the nature and frequency of a violation, Gling may hide or remove content, issue warnings, restrict features, or suspend an account. If you disagree with an action, you may request a review by emailing the operator.',
          'Gling may also suspend or terminate an account, or remove content, where these Terms have been violated, where it is necessary to protect users, third parties, or the Service from a risk of harm, or where the law or a valid legal request requires it. Where it is safe and lawful to do so, Gling will tell you about the action and the reason, and you may ask for a review or challenge the action in court. Suspension or termination does not affect subscriptions purchased through an app store, which remain subject to Section 8 and the store\'s refund process.',
        ],
      },
      {
        title: '7. Account Deletion',
        paragraphs: [
          'You can request account deletion under Settings in your profile, or use the external request method described on the account deletion page. The scope of deletion and the retention exceptions are set out in the Privacy Policy and the account deletion notice.',
        ],
      },
      {
        title: '8. Optional Membership Subscriptions',
        paragraphs: [
          'Personal membership has 4 tiers: free Basic and paid Plus, Pro, and Premium. Story posts may be written in unlimited numbers on every tier. Abuse-prevention rules apply to repeated identical content and excessive requests. One-to-one conversations are free on every tier and can be started right away, with no limit on the number of chats or slots. Meetups provide 3 seats on Basic, 5 on Plus, 10 on Pro, and 20 on Premium, counting both meetups you host and meetups you join after approval. The maximum size of a meetup you host is 10 people on Basic, 30 on Plus, 100 on Pro, and 500 on Premium, and you may appoint up to 1 co-host on Basic, 1 on Plus, 3 on Pro, and 5 on Premium. Meetup management tools such as templates, automatic approval of requests, attendance tracking, waitlist notices, recurring sessions, and statistics are free on every tier.',
          'The limit on active Wanted and For Sale posts is 5 on Basic, 10 on Plus, and 20 on Pro and Premium, and each post expires 14 days after it is published. You may bump a post once every 48 hours on Basic, 36 hours on Plus, 30 hours on Pro, and 24 hours on Premium.',
          'Business membership has 4 tiers, Free and paid Plus, Pro, and Premium, and applies per business. A business may publish 1 business post per month on Free, 2 on Plus, 5 on Pro, and 10 on Premium. Bumps are counted across all of a business\'s posts: once every 5 days on Free, 2 days on Plus, 24 hours on Pro, and 12 hours on Premium, with a maximum of 2 bumps per month on Free. A business may invite up to 1 co-manager on Plus, 2 on Pro, and 5 on Premium. Invitation links and AI assistant connections are available on paid tiers only. Terms and pricing for the Gling-managed service, in which Gling writes and publishes posts on a business\'s behalf, are provided on request.',
          'You can send one-to-one messages without a request or the other person\'s acceptance, and no seat is locked after a conversation ends. Blocking, reporting, and abuse-prevention rules continue to apply. Joining a meetup requires the host\'s approval, and pending, declined, or withdrawn requests do not use a meetup seat.',
          'A seat is returned immediately when a meetup ends or you leave it. If you voluntarily leave 3 different approved meetups within any 24-hour period,, you cannot join new meetups for 12 hours. Leaving the same event counts only once. Natural endings, withdrawing a request before approval, and a host disbanding the meetup or removing you do not count as leaving. Leaving again during a restriction does not extend the current restriction.',
          'You may host up to 3 Chilling events in any 24-hour period and up to 10 in any 7-day period, and cancelling an event does not restore the count. If you disband an event with approved participants early for the second time within 7 days, you cannot host new events for 24 hours. Shortening the end time or changing an event to a one-time type after participants are approved also counts as disbanding early. Natural endings and cancelling an event with no participants do not count.',
          'Abuse-prevention rules apply equally to free and paid tiers and are not reset by a subscription change, a report, or a block. During a restriction you can still use your existing meetups and leave, report, and block. If you move to a lower tier, existing relationships and records remain, and new participation is allowed within the seats available on that tier.',
          'To prevent repeated unwanted contact, Gling limits how quickly you can start conversations with new people and send messages. A 24-hour restriction on contacting someone again continues to apply where a request was declined or cancelled under the previous request system. These limits are not a per-tier cap on the number of conversations.',
          'For products on sale, the price, currency, and billing period are shown on the purchase screen and in the store\'s confirmation dialog. Subscriptions renew automatically for the period you select, and changes, cancellations, and refund requests follow the procedures of the Apple App Store or Google Play, whichever you paid through. If you turn off renewal, benefits normally continue until the end of the paid period, and the limits that apply may change depending on expiry, refunds, or billing grace status. Apple and Google are not parties to these Terms and are not responsible for the Service, but their own terms govern your purchase.',
          'A lower limit does not automatically delete existing posts or conversations or remove you from meetups you have joined. The current limit applies to new trade posts and new meetup participation, and one-to-one conversations are not restricted by subscription expiry or a tier change. A purchase belongs to the Gling account it was first linked to, so restore purchases using that account.',
          'Deleting the app or your Gling account does not cancel automatic billing in the store. Before you delete your account, check whether to cancel under Manage Subscription in Membership.',
        ],
      },
      {
        title: '9. Liability and Changes',
        paragraphs: [
          'Posts, transactions, meetups, and external links between users are used at each user\'s own judgment and risk. Gling is not a party to any transaction or arrangement between users, does not run background checks on users, and does not guarantee the conduct of any user, host, or business.',
          'Each user who takes part in a meetup is responsible for what happens there. If a user reports a problem, however, Gling will review the relevant records and take necessary action, and will cooperate as fully as it can, including by responding to requests that law enforcement agencies or courts make in accordance with the law. Gling is liable under applicable law for damage caused by its own intentional act or fault.',
          'NOTICE TO CONSUMERS IN QUÉBEC: The next two paragraphs do not apply to you to the extent that the Québec Consumer Protection Act or other Québec law prohibits them.',
          'To the extent permitted by applicable law, the Service is provided "as is" and "as available", and Gling does not warrant that the Service will be continuous, uninterrupted, or error-free, or that User Content is accurate. To the extent permitted by applicable law, Gling is not liable for indirect, incidental, special, or consequential damages, or for loss of profits or data, and Gling\'s total liability for any claim relating to the Service is limited to the greater of the amount you paid for the Service in the 12 months before the claim arose and CAD $100. These limits do not apply to liability for intentional or gross fault, to bodily or moral injury, or to any other liability that cannot be limited by law.',
          'To the extent permitted by applicable law, you agree to compensate Gling for reasonable losses and costs arising from third-party claims caused by your User Content or your breach of these Terms.',
          'Gling may amend these Terms, including the features and limits of the Service, membership benefits and limits, conduct standards, and enforcement procedures. At least 30 days before an amendment takes effect, Gling will send you a written notice in the app or by email that sets out the new or amended clause, the clause as it read before, the effective date, and your rights under this paragraph. You may refuse the amendment and end your agreement with Gling, at no cost and without penalty, by deleting your account before the amendment takes effect or within 30 days after it does. If you do not end the agreement, the amended Terms apply to you from the effective date. Subscriptions purchased through an app store are cancelled and refunded through that store. Inquiries and objections are received at the operator email address.',
          'If you have a complaint about the Service, we encourage you to email the operator first and give Gling an opportunity to resolve it. Doing so is optional. It does not limit any right you have under consumer protection law, including the right to apply to a court or to take part in a class action, and it does not stop any limitation period from running.',
          'Nothing in these Terms excludes or limits any right you have under consumer protection or other law that cannot be waived or limited by contract. If any provision of these Terms is found unenforceable, the remaining provisions continue in effect. Gling\'s failure to enforce a provision is not a waiver of it. Gling may transfer these Terms to a successor that takes over operation of the Service, and will notify you of the transfer in the app or on the website.',
        ],
        bullets: [`Service and Terms inquiries: ${CONTACT_EMAIL}`],
      },
      {
        title: '10. Meetup Host Quest',
        paragraphs: [
          'The Meetup Host Quest is a promotion that begins with a code sent by the Gling team. Each person may take part only once ever, and the maximum amount a person can receive is CAD $20. Multiple accounts used by one person, and accounts that share an email address, phone number, or device, are all treated as one person. A person who has already taken part cannot start again with another account.',
          'Whether each stage has been completed, and the amount earned, are determined by Gling\'s server-side criteria. Accrued amounts are confirmed after 14 days without a report, no-show, account deletion, or attendance cancellation. If a report is received, confirmation is postponed until the review is complete.',
          'Cash is paid only to members who reside in Canada, in a single Interac e-Transfer after the full CAD $20 has been confirmed. Before sending payment, the Gling team checks the number of people in the meetup photo, the attendees\' confirmation responses, and the name registered with the bank. If the names do not match or the check is not complete, payment is not sent.',
          'If you do not reach CAD $20 within 60 days of starting the quest, the amount confirmed by then is converted into a membership pass. The pass lasts 14 days for every CAD $10 confirmed, with any part of a day dropped, up to a maximum of 28 days. If you completed the first-meetup stage you receive a Pro pass; otherwise you receive a Plus pass.',
          'If fraud is confirmed, such as fake accounts, collusive attendance confirmation, or manipulated photos, the related accruals are cancelled. The Gling team may stop new quests from starting or end quests in progress for budgetary or operational reasons. When a quest ends for a reason other than fraud, the confirmed amount is converted into a membership pass under the criteria above. If you delete your account during a quest, the quest ends, and the confirmed amount is neither paid nor converted into a pass.',
        ],
      },
    ],
  },
  privacy: {
    title: 'Privacy Policy',
    eyebrow: 'Privacy Policy',
    effectiveDate: 'November 17, 2026',
    summary: 'Gling processes service data, including posts, comments, and conversations. All new content is subject to automated safety analysis, and authorized administrators may review it, with an audit log kept of each review.',
    sections: [
      {
        title: '1. Operator and Scope',
        paragraphs: [
          `This Policy applies to the Gling app and website. Privacy inquiries and requests to access, correct, or delete personal information may be sent to ${CONTACT_EMAIL}. The person responsible for the protection of personal information at Gling can be reached at the same address.`,
        ],
      },
      {
        title: '2. Information We Process',
        bullets: [
          'Account information: the provider user identifier supplied by Apple, Kakao, or Google, email address (if provided), name or nickname, and profile photo',
          'Profile information: the nickname, city and neighbourhood, bio, profile photo, and verification status you set',
          'Optional private account information: the name and date of birth you enter yourself after giving separate consent to their collection and use, and the times of consent and changes. Your current age is calculated from your date of birth. This information is not treated as identity verification.',
          'Service content: posts, comments, photos, hashtags, reactions, saves, shares, views, meetup requests, blocks, reports, and one-to-one or group conversations and messages. Place names and coordinates you attach to a post are also part of the post.',
          'Operational and security information: creation and modification times, account status, safety analysis results, report handling, records of administrator access and actions, and service error logs',
          'Usage statistics: for logged-in members, the type of screen viewed, access time, app version, and platform (iOS, Android, or web). Statistics records do not store IP addresses, search terms, conversation content, post identifiers, or URL query strings.',
          'Consent records: the time you agreed to the Terms, the Privacy Policy, and external AI processing, and the version of each document',
          'Optional AI input: the photos, city, category, and writing hints you choose when you request an AI draft',
          'Business reviews: the author\'s account, the business, the review type (product or service, or employment), a score from 1 to 10, and optional review text. If you request verification, Gling privately stores the photo you select of a receipt, or of a document that can confirm actual employment such as an employment or career certificate or a pay stub, together with its review status. Employment evidence should show only what is needed to confirm the company, the worker, and the employment history; please redact resident registration numbers, SINs, account numbers, and unnecessary pay details. Do not submit identity documents. Please also redact unnecessary names, phone numbers, and card numbers on receipts.',
          'Business profiles: the logo and banner photos selected by a business operator account, and the business information already registered, used for displaying and managing the profile',
          'Membership information: your Gling account identifier, the product and store purchased, transaction and receipt information, subscription status and expiry time, and app and device environment information processed by the purchase SDK. Gling does not directly collect card numbers or store passwords.',
          'Meetup Host Quest information: the quest code and progress and accrual status; meetup attendance, QR check-in, and attendance confirmation records used to confirm each stage; a hash that distinguishes the checked-in device (a value that cannot be reversed to the original); the group photo taken with the in-app camera during a meetup and sent to Gling; the email address and bank-registered name you enter when requesting payment; the payment date, amount, and last 4 digits of the transfer reference; and the confirmation messages the Gling team sends to attendees and their replies. QR check-in does not use location information.',
          'Meetup poll information: the date and place options you choose in a meetup poll. They are stored to count votes and run the meetup. Other members see only the number of votes per option, and no one else, including the host, can see who voted for what. Only you can see your own vote. This information is deleted when your account deletion is complete.',
          'Waitlist notification information: when you tap "Notify me when it opens", Gling stores the event or place you are waiting for and its city. Other members see only the number of people waiting. The information is deleted when the meetup opens and the notification is sent, when you cancel, or when your account deletion is complete.',
          'Advertising information: the Google Mobile Ads SDK, which serves feed ads, may process approximate location inferred from IP address, device and app identifiers, ad impressions and interactions, and diagnostic information to deliver and measure ads and prevent fraudulent use. Gling does not pass your name, date of birth, GPS coordinates, or post, photo, or conversation content to ad requests.',
        ],
      },
      {
        title: '3. Purposes of Use',
        bullets: [
          'Providing login, profiles, local feeds, comments, conversations, meetups, and notifications',
          'Confirming use or employment through receipts and employment evidence attached to business reviews, and deciding whether to publish those reviews. Evidence is used only for this verification and any necessary safety review, and is not used for advertising or external AI analysis.',
          'Verifying subscription purchases, applying benefits, restoring purchases, and reflecting renewal, expiry, and refund status',
          'Handling user reports, detecting safety risks such as spam, fraud, harassment, threats, and doxxing, and protecting the Service',
          'Generating AI post drafts, applying usage limits, and improving features',
          'Translating posts and comments: posts and comments written in another language are shown in the reader\'s app language. Translations are stored on the server so the same post is not translated again, and are deleted when the original is edited or deleted. Public posts written by business accounts that have agreed to publication are also translated into English and published as English pages on the Gling website. Like the Korean originals, these pages can be viewed by visitors who are not logged in and may be collected by search engines and AI services. When the original is edited or deleted, the English page on the Gling website is usually updated or removed within a day. A business that does not want English pages may tell Gling at the operator email address; its posts will no longer be translated, and English pages already published will be taken down.',
          'Responding to account inquiries, account deletion, objections, and legal obligations',
          'A name you choose to provide is used to confirm your private account information and respond to safety incidents. Your date of birth is used to confirm your account, respond to safety incidents, and help you consider a meetup\'s recommended age range. Your original name and date of birth are not shown to other users and are not used for advertising or external AI analysis. You may apply to a meetup even if you fall outside the recommended age range or have not provided this information. Information you enter yourself is not the result of a legal name or date-of-birth verification and does not raise your verification level. Information you consented to for an earlier purpose only is not used for recommended age ranges until you consent to that new purpose.',
          'Aggregating usage trends and purchases by member, city, and membership to improve the Service and the effectiveness of promotion',
          'Confirming completion of Meetup Host Quest stages, detecting whether one person is taking part through multiple accounts, checking details before payment, and sending payment by Interac e-Transfer. The email address and name used for payment are used only for payment and that check, and neither this information nor group photos are used for advertising or external AI analysis.',
        ],
      },
      {
        title: '4. Visibility and Service Providers',
        paragraphs: [
          'Public posts and part of the author\'s profile may be shown to other users and to visitors who are not logged in. Public Today posts and the Wanted and For Sale posting history also include the transaction-complete status set by the author. Deleted or private posts, conversations, and reports are not shown to ordinary users.',
          'Visitors who are not logged in can also see a public post\'s title, the beginning of its body, its main photo, posting date, comment count, author nickname, and city and topic. Search engines such as Google, Naver, and Bing, and AI search and chat services, may collect this content, show it in search results or answers, and use it to train AI models. Posts by business accounts and by Gling\'s official account (Gling Editor) may have their entire body published in the same way.',
          'Places and businesses you save are visible by default to users who have become your friends by accepting a friend request. Friends can see them on your profile map and under "Places friends saved" on the map screen. Wanted and For Sale posts and profiles you save are not shown. If you turn off "Show my saved places to friends" in Settings, they are not shown to friends, and they are not shown between users who have blocked or reported each other.',
          'If you set a saved folder to "Visible to friends", friends can see the folder name, description, and cover photo, and the places and businesses in it. Posts and people you add to a folder, and notes you leave on saved items, are not shown to friends. If you turn off "Show my saved places to friends", your folders are not shown to friends either.',
          'If you invite a friend to a saved folder, your nickname and the folder name are sent to that friend in a notification. A friend who accepts the invitation can see the folder name, description, cover photo, and the places and businesses in it regardless of its visibility setting, and can add places they have saved or remove places from the folder. Places added to a shared folder are shown to anyone who can see the folder. They remain if the person who added them leaves the folder and are deleted if that person deletes their account. The list of friends building a folder together is visible only to the folder\'s creator. Unfriending, blocking, or reporting ends the shared folder arrangement.',
          'In a public meetup, the meetup profile name, one-line bio, and interests of approved members are shown to logged-in members who can see that meetup. Photos, area, application answers, and applicants who have not been approved are not shown, and members who have blocked or reported each other are not shown to each other. Approved members of the same meetup can see each other\'s name, one-line bio, and interests, and photos are shown only if the member has allowed it in their meetup profile. Invite-only meetups do not appear in meetup lists, feeds, search, the map, or share previews. They can be seen only by the host, invited members, members who joined through an invitation link, and applicants, and the member list is not shown outside the meetup.',
          'If you take over as a meetup\'s host, the name in your meetup profile is shown as the author name of that meetup\'s post and, like the nickname on a public post, can be seen by visitors who are not logged in. Your city, one-line bio, interests, and, if you have set a public photo, that main photo are shown only to logged-in members who can see the meetup. Answers to profile questions and other photos are not shown.',
          'Reviews of recurring meetups publish the reviewed score, review text, and author nickname after attendance at a completed session is confirmed. One-time meetups do not accumulate meetup ratings. Original individual conduct ratings and attendance appeals are private and are reviewed by the Gling team. Gling user reviews are ratings from 1 to 10 in 0.5-point steps and are shown, based on the last 30 days, once there are at least 5 different reviewers; conversation reviews and reviews of meetings with confirmed attendance are shown separately. Only the most recent review of the same person is counted, and earlier conduct ratings are not converted into new review scores. Reviews of 5 points or lower require a reason and are counted after review by the Gling team. Negative ratings are counted after human review, and ratings under appeal are excluded from totals during review. Scores and activity history do not mean identity verification or a guarantee of safety.',
          'Product and service reviews are shown to other users, with the score, review text, author nickname, and a verified badge, and included in the public average score only after receipt verification; employment reviews are shown and included only after an administrator confirms evidence proving actual employment. Unverified product and service reviews can be seen only by the author, the business\'s approved operator accounts, and authorized administrators. Unverified employment reviews can be seen only by the author and authorized administrators and are not visible to the business. Original receipts and employment evidence can be viewed only by the author and the administrators reviewing verification, and are not shown to the business or to ordinary users.',
          'Meetup Host Quest group photos and payment information are not made public and can be seen only by the member who sent them and authorized administrators. Administrator viewing of photos is recorded in the audit log. On the quest screen, a host can see the nicknames of attendees of meetups they hosted and of members who signed up with their invite code, and, for anyone not counted toward the quest, the reason (for example, did not check in by QR). However, anyone not counted because of an account check (for example, judged to be another account used by the same person) is shown only as "Not counted because they didn\'t meet the quest conditions", without showing which member or what information overlapped.',
          'For a business that has agreed to publication and has a public description, its name, city, category, description, address, the phone number and business hours it has entered for public display, and its saved logo and banner are shown to visitors who are not logged in and may be collected by search engines. Photos selected but not yet saved are not made public.',
        ],
        bullets: [
          'Supabase: authentication, database, file storage, and server functions',
          'Apple, Kakao, and Google: processing the social login you choose',
          'Apple App Store, Google Play, and RevenueCat: store payments and subscription verification, restoration, and status synchronization. Your Gling account identifier and purchase, app, and device environment information are sent to RevenueCat. Post, photo, comment, and conversation content is not sent for payment processing.',
          'Google AdMob: delivering and measuring feed ads and preventing fraudulent use. On iOS, Gling first requests Apple\'s App Tracking Transparency (ATT) permission and runs the ad SDK only if you allow it. If you decline, or tracking is restricted on your device, no AdMob ads are requested and all other Gling features remain available. If you allow it, your device advertising identifier and app activity may be linked with other companies\' data to measure ad performance and prevent fraudulent use. Gling does not request personalized ads, and shows Google\'s consent screen in regions where it is required. You can change your Google consent under Ad privacy settings in Settings, and iOS tracking permission under Settings > Privacy & Security > Tracking on your device.',
          'Google Analytics: measuring clicks on external account link buttons in business descriptions. The server sends the business and post identifiers, the public business name, city, whether the click came from the app or the web, and a hash of a temporary session. Gling does not send user account identifiers, contact details, input values, post or conversation content, photos, coordinates, full URLs, or device advertising identifiers. Gling does not permit this information to be used for Google ad personalization or for sharing ad user data.',
          'OpenFreeMap: to display maps based on OpenStreetMap, Gling requests the data and images for the map area on screen. In the process, your IP address and map request information are sent to the provider and processed under the provider\'s privacy policy (https://openfreemap.org/privacy/). Gling does not include login tokens, account information, or post or conversation content in map requests. Address lookup uses the device\'s built-in address search service.',
          'OpenAI: after obtaining your express consent, safety classification of all new posts, comments, conversation messages, business review text, meetup reviews, conduct ratings, and attendance appeals; generation of photo-based post drafts you request; and translation of posts and comments when you tap Translate or turn on automatic translation. For translation, only the post\'s title and body are sent, with links, email addresses, mentions, and hashtags masked. Receipt and employment evidence photos attached to business reviews are not sent for this safety classification. Requests use a setting that disables storage, and Gling does not train its own models on user content. Separately from that consent, English pages on the Gling website are created by sending public posts of business accounts that have agreed to publication to OpenAI for translation. In that case, only the title and body shown on the Korean public page are sent, links, email addresses, mentions, and hashtags are masked, and a setting that disables storage is used.',
          'Through contracts and technical settings, Gling requires its service providers to protect personal information to a standard equal to or higher than this Policy, and sends them only the information they need.',
          'Gling may share necessary information with the relevant authorities or legal advisers where required by law or where needed to respond to an urgent risk to life or safety.',
        ],
      },
      {
        title: '5. Automated Safety Analysis and Administrator Access',
        paragraphs: [
          'All new posts, comments, meetup reviews, conduct ratings and appeals, one-to-one and group conversation messages, and the names and descriptions of saved folders that are visible to friends or built together with friends are analyzed automatically on the server for safety, whether or not they have been reported. Authorized administrators may review posts, comments, user history, conversations, and messages for safety operations and policy enforcement. Administrator views and actions are recorded in an audit log.',
          'Conversations are not an end-to-end encrypted service. AI assists with detection and prioritization, and no permanent sanction is finalized without human review.',
        ],
      },
      {
        title: '6. Retention and Deletion',
        paragraphs: [
          'If you agree to optional location sharing for city recommendations and allow the device permission, Gling checks your location once, only when you log in or create a post or meetup, to recommend a nearby community. Gling does not track your location continuously or in the background, and if you decline the permission you can still use the Service by choosing a city yourself.',
          'The location made public through city recommendations is the city you choose. The device coordinates, accuracy radius, measurement and server receipt times, and related account and post IDs that Gling stores at login or on publishing for this recommendation are a private record kept for safety operations, and only authorized administrators can view them, with an audit log kept. Private location records used for city recommendations are not used for advertising or external AI analysis. This information does not verify your identity or that you were actually present at a place.',
          'If you attach a place by choosing a map pin or your current location while writing and then publish the post, the attached place name and coordinates are made public in the post and on the combined map. The combined map also follows the post\'s login, blocking, reporting, and visibility status. This is separate from the location sharing setting for city recommendations, and your current location is checked only once, when you tap the button. The location checked is not stored as a location record on Gling\'s server until you attach it to a post. You can remove a published location by deleting the attachment while editing the post, or by deleting the post, and it follows the same retention and safety analysis rules as the post.',
          'Location records for city recommendations are excluded from queries 30 days after receipt and deleted in the next hourly deletion job. If you turn off location sharing for city recommendations in Settings, Gling stops collecting new locations for this purpose and deletes the stored location records. When your account deletion is complete, your location sharing setting and location records are also deleted.',
          'When you delete a post or your account deletion is complete, the post usually disappears from Gling\'s public website within a day. Search results or copies held by search engines and AI services may remain visible for some time until those services check the page again, and content they have already collected is governed by their own policies. If it needs to be removed sooner, tell Gling at the operator email address, and Gling will request removal of the search results from Google, Naver, and Bing.',
          'Accounts and content are retained while the Service is provided to you. When your account deletion is complete, your content, conversations, uploaded files, and activity, report, and safety records are deleted from the active database and file storage.',
          'Receipt and employment evidence linked to reviews, and verification records, are also kept privately to provide the Service and are deleted when your account deletion is complete. The retention exceptions below apply only to information strictly necessary to meet a legal retention obligation or to handle an ongoing dispute.',
          'The name and date of birth you choose to enter can be viewed only by you and authorized administrators, and administrator viewing is recorded in the audit log. You can use the Service without entering them, and you can view, correct, or delete them in the app\'s Settings. The current values are kept until you withdraw your consent to their collection and use and delete them, or your account is deleted.',
          'To improve service quality, Gling collects screen navigation, fixed button identifiers and clicks, time spent on the active screen, scroll depth, and records of completed sign-ups and meetup requests. Input values, search terms, conversation content, photos, and full URLs are not included in behavioural analytics. For logged-in members this data is linked to the account; visits to the app while logged out and to the public website are counted using a temporary session created in memory and are not used for ad tracking. The inbound channel attached to a link (a fixed value such as Instagram or KakaoTalk) is also recorded, and the public website keeps this value only while the browser tab is open. Raw data is kept for up to 90 days, and data linked to an account is deleted when account deletion is complete.',
          'To see where new members heard about Gling and decide on promotion channels, if you answer the question "Where did you hear about Gling?" right after signing up, the single option you choose (Instagram, Threads, Naver Blog or Cafe, a friend or acquaintance, search, KakaoTalk, or other) is linked to your account and kept separately. Skipping the question does not affect sign-up or use, and the answer is deleted when your account deletion is complete.',
          'Google Analytics data on business button clicks does not include identifiers linked to member accounts and is aggregated by temporary session. Individual event and session data is kept for 2 months. Performance reports provided to businesses include only aggregate click and view counts and do not identify the members who clicked. A click to an external page alone is not treated as evidence that an inquiry, purchase, or sale occurred.',
          'When your account deletion is complete, your Supabase authentication account and social login connection information are also deleted. For accounts that log in with Apple, Gling asks you to re-authenticate just before deletion and also revokes the Apple token. Only information strictly necessary to meet a legal retention obligation or to handle an ongoing dispute is kept separately until that purpose ends, and then deleted.',
          'Meetup Host Quest group photos are deleted 30 days after the Gling team completes its check, or, if not checked, 90 days after upload. The email address and name used for payment are deleted 365 days after payment is sent or withheld, and are deleted immediately, together with the photos, when your account deletion is complete. Quest participation records, and hashes created from email addresses, phone numbers, and devices, are kept after account deletion so that each person takes part only once and does not receive payment twice to the same email address, and are deleted 1 year after the quest program ends. Payment records (payment date, amount, and last 4 digits of the transfer reference) are tax records and are deleted 6 years after the end of the year in which payment was sent. Years are determined in Vancouver time.',
          'If you cannot use the app, you can request full deletion by email as described on the account deletion page.',
          'When you request account deletion, Gling also requests deletion of the linked customer data held by RevenueCat. Transaction records and automatic renewals held by the stores are governed by each store\'s policies and subscription management procedures.',
        ],
      },
      {
        title: '7. Processing Outside Canada and Safeguards',
        paragraphs: [
          'Service providers\' servers may be located outside Canada, and information may be accessed under the laws of the place where it is processed. Gling uses encryption in transit, Supabase row-level security, role-based administrator permissions, server-only secret keys, and administrator audit logs.',
          'No security method guarantees absolute safety. If you suspect a breach, please tell Gling.',
        ],
      },
      {
        title: '8. Your Choices and Rights',
        bullets: [
          'You can edit your profile information in the app and consider who can see a post before publishing it.',
          'You can request deletion of your account and linked data in the app or through the external web method.',
          'You can request access to or correction of your personal information, or ask about how it is processed, by emailing the operator. You can withdraw your consent to external AI safety processing by deleting your account in the app or requesting deletion by email. Because automated safety review is a condition of operating the Service, withdrawing this consent ends your use of the Service.',
          'Depending on where you live, you may have other rights under applicable privacy law, and you may file a complaint with the privacy regulator where you live, such as the Office of the Privacy Commissioner of Canada, the Office of the Information and Privacy Commissioner for British Columbia, or the Commission d\'accès à l\'information du Québec.',
        ],
      },
      {
        title: '9. Children and Changes to This Policy',
        paragraphs: [
          'Gling is not designed for children under 13. If you learn that information about a child under 13 has been collected, please ask the operator to delete it.',
          'If the purposes of processing or disclosures to third parties change materially, Gling will notify you in the app or on the website before the change takes effect and will obtain any consent required.',
        ],
        bullets: [`Privacy inquiries: ${CONTACT_EMAIL}`],
      },
    ],
  },
  'account-deletion': {
    title: 'Account Deletion',
    eyebrow: 'Account Deletion',
    effectiveDate: 'September 10, 2026',
    summary: 'Even if you cannot use the app, you can request deletion of your Gling account and linked data by email.',
    sections: [
      {
        title: 'Delete Directly in the App',
        bullets: [
          'Open the Profile tab in the Gling app.',
          'Go to Settings and select "Delete account".',
          'After you complete two confirmations, your active service data is deleted and you are logged out.',
          'If you have a subscription, first turn off automatic renewal under Manage Subscription in Membership. Deleting the app or your account alone does not stop store billing.',
        ],
      },
      {
        title: 'If You Cannot Access the App',
        paragraphs: [
          `From the email account you used to sign up, send a message to ${CONTACT_EMAIL} with the subject "gling account deletion request". Include only your login provider (Apple or Kakao) and the email address needed to identify your account. Do not send passwords, verification codes, or copies of identity documents.`,
          'The operator will confirm ownership of the account and reply with the result. If an exception requires information to be kept for legal or safety reasons, the reply will state what is kept and why.',
        ],
      },
      {
        title: 'Data That Is Deleted',
        bullets: [
          'Your profile nickname, city and neighbourhood, bio, and uploaded profile photo',
          'Posts, comments, photos, reactions, saves, and share and view records',
          'Business reviews, receipt and employment evidence photos, and verification records',
          'Conversations, messages, meetup requests, notifications, and data related to blocks and reports',
          'AI draft usage records, the safety review queue, and administrator access records related to you',
          'Your Supabase authentication account and Apple, Kakao, and Google login connection information',
        ],
      },
      {
        title: 'Retention to Prevent Duplicate Participation',
        paragraphs: [
          'So that each person takes part in the Meetup Host Quest only once and does not receive payment twice to the same email address, quest participation records and hashes created from email addresses, phone numbers, and devices (values that cannot be reversed to the original) are kept after account deletion. These records are deleted 1 year after the quest program ends.',
        ],
      },
      {
        title: 'Legal Retention Exceptions',
        paragraphs: [
          'Only information strictly necessary to meet a legal retention obligation or to handle an ongoing dispute or security incident may be kept, on a limited basis, until that purpose ends. If an exception applies, Gling will tell you what is kept, why, and for how long.',
          'If you received a Meetup Host Quest payment, the payment record (payment date, amount, and last 4 digits of the transfer reference) is a tax record and is kept, even after account deletion, until 6 years after the end of the year in which payment was sent.',
        ],
        bullets: [`Account deletion requests: ${CONTACT_EMAIL}`],
      },
    ],
  },
} as const satisfies Record<LegalDocumentSlug, LegalDocument>;
