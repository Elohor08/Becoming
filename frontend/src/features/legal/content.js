/**
 * The words of the Privacy, Terms and Community guidelines pages (Step 42).
 * Keep them true to what the app does: when a feature or a service provider
 * changes, change these too and move UPDATED on.
 *
 * Each section's body is a list of paragraphs; a nested list is a bullet list.
 * "{email}" becomes a link to CONTACT_EMAIL.
 */

export const UPDATED = "3 January 2027";
export const CONTACT_EMAIL = "elohorluv1@gmail.com";
export const MIN_AGE = 13;

const privacy = {
  title: "Privacy",
  intro:
    "Becoming is a place to work on who you're becoming: your journeys, habits, journal and the people who walk with you. A lot of that is personal, so this page explains plainly what we keep, who can see it, who helps us run Becoming, and what you can do about it. If anything is unclear, write to {email}.",
  sections: [
    {
      heading: "Who we are",
      body: [
        "Becoming (\u201cwe\u201d, \u201cus\u201d) runs the Becoming website and app at becominghq.vercel.app. We're responsible for the personal information you give us there, under the Nigeria Data Protection Act 2023 and other laws that apply.",
      ],
    },
    {
      heading: "What we keep",
      body: [
        [
          "Your account: name, username, email address, date of birth, time zone, and your password, which is stored only in a scrambled (hashed) form that we can't read.",
          "Your profile: anything you add, such as a photo, cover picture, bio, location, interests and the person you're becoming.",
          "What you create: journeys, goals, milestones and evidence, habits and ticks, tasks, weekly goals, journal entries, vision boards, your year plan and check-ins.",
          "What you share with others: posts, replies, encouragements, Growth Circles you join, challenges, accountability partners, follows and messages.",
          "Becoming AI, if you switch it on: your conversations, the memories you let it keep, and your choices about what it may read.",
          "How you use Becoming: which days you use it and what you do there (for example ticking a habit), so we can show your progress, send the reminders you asked for and notice when someone might need a gentle check-in.",
          "Your devices: if you allow notifications, the address your browser gives us for sending them. If you install the app, it keeps a copy of your account and Today on your device so it can open without a connection. To keep your account safe, we remember the kind of device and browser you sign in with (for example "Chrome on Windows", not your location) and email you when your account signs in on a new one, or when someone gets your password wrong several times.",
          "Visits to our public pages: when you open the home page or sign-up page, your browser keeps a random code (not a cookie, and not linked to your name), and we note that the code visited, how far it got in signing up, and the link it came from (for example a WhatsApp post). If you then create an account, your account keeps that code and where you came from. We use this only to count visitors and see which places bring people to Becoming.",
        ],
      ],
    },
    {
      heading: "Who can see what",
      body: [
        "Your journal, habits, tasks, notes and AI conversations are only for you. Journeys and vision boards are private unless you make them public. Your profile is public unless you make it private, and you can choose whether people can find you, who can message you and who can ask you to be their accountability partner, in Settings.",
        "Posts are seen by the community, or only by a Growth Circle when you post there. Messages are seen by the people in the conversation. People you chat with can see when you have Becoming open and when you're typing, unless you turn off \"Show when I'm online\" in Settings. The dot itself isn't saved anywhere.",
        "Our team and circle moderators can see content that is reported to them, including the messages you choose to report, so they can keep the community safe. Becoming's admins can also see account details and how active members are, to run and improve the service. They don't read your private journal or your private messages.",
      ],
    },
    {
      heading: "Why we use your information",
      body: [
        [
          "To run Becoming for you: saving your work, showing your progress and making the features you use work.",
          "To keep you in touch: the emails, reminders and notifications you've chosen. You can change these at any time in notification settings, and reminder and update emails have a link to stop that kind of email. Emails about your account itself, such as confirming your address or resetting your password, are always sent.",
          "To keep the community safe: handling reports, blocks, warnings and suspensions.",
          "To look after the service: fixing problems, preventing abuse and understanding, in totals, how Becoming is used.",
        ],
        "We rely on our agreement with you (the Terms) to run the service, on your consent for things like Becoming AI and push notifications, and on our legitimate interest in keeping Becoming safe and working. We don't sell your information, and we don't show adverts.",
      ],
    },
    {
      heading: "Who helps us run Becoming",
      body: [
        "We use a few trusted services. They handle your information only to provide their service to us, and some of them store it outside Nigeria, for example in the United States or Europe.",
        [
          "Vercel hosts the website and creates link previews for milestones you share.",
          "Render runs our server.",
          "MongoDB Atlas stores our database.",
          "Cloudinary stores the photos and files you upload.",
          "Brevo sends our emails.",
          "Google Fonts provides the lettering on our pages, so your browser asks Google for it.",
          "Google Gemini powers Becoming AI. For now we use Gemini's free service: Google may use what you send to Becoming AI to improve its products, and people at Google may read it. Becoming AI is off until you choose to switch it on, and we remind you of this when you do.",
          "Push notifications are delivered by your browser's own service (for example Google, Apple or Mozilla).",
        ],
      ],
    },
    {
      heading: "Your choices and rights",
      body: [
        [
          "See and download your information: Settings → Download your data.",
          "Correct it: edit your profile, your work, or your email address in Settings.",
          "Delete it: delete any item, or delete your whole account in Settings. Deleting your account removes your account and everything you created, including your photos. Where other people replied to you, your replies are blanked so their conversation still makes sense.",
          "Change your mind: switch Becoming AI, emails and notifications off at any time.",
          "Ask us: write to {email} to ask about your information, object to how we use it, or ask us to limit it. You can also complain to the Nigeria Data Protection Commission.",
        ],
      ],
    },
    {
      heading: "How long we keep it",
      body: [
        "We keep your information while your account is open. When you delete your account, it is removed from our database straight away and from our providers' backups as they cycle. A record of moderation actions (what was done, when and by whom) is kept so we can look back at decisions that protect the community.",
      ],
    },
    {
      heading: "Keeping it safe",
      body: [
        "Connections to Becoming are encrypted, passwords are hashed, and each person only reaches their own private information. No system is perfectly secure, so use a strong password that you don't use anywhere else. If we learn of a breach that puts you at risk, we'll tell you and the authorities as the law requires.",
      ],
    },
    {
      heading: "Young people",
      body: [
        `You must be ${MIN_AGE} or older to use Becoming. If you're under 18, please use Becoming only with a parent's or guardian's permission. If we learn that someone under ${MIN_AGE} has an account, we'll delete it. Parents or guardians can write to {email}.`,
        "We ask for your date of birth when you join. It's private, never shown on your profile, and only used to keep younger members safer. If you're under 18, only people you follow can message you or invite you to be accountability partners, you won't appear in search or suggestions except to people you follow, and moderators see that you're under 18 (not your age or birthday) so they can take extra care.",
      ],
    },
    {
      heading: "Changes to this page",
      body: [
        "When Becoming changes, this page will too. We'll update the date at the top, and for important changes we'll tell you in the app or by email before they take effect.",
      ],
    },
  ],
};

const terms = {
  title: "Terms",
  intro:
    "These terms are the agreement between you and Becoming when you use the Becoming website and app. By creating an account you agree to them and to our Community guidelines. Please read them; they're written to be short and plain.",
  sections: [
    {
      heading: "Who can use Becoming",
      body: [
        `You must be ${MIN_AGE} or older. If you're under 18, you need a parent's or guardian's permission, and they agree to these terms for you. One account per person, in your own name, with information that's true.`,
      ],
    },
    {
      heading: "Your account",
      body: [
        "Keep your password to yourself and tell us at {email} if you think someone else is using your account. You're responsible for what happens in your account. You can delete it at any time in Settings.",
      ],
    },
    {
      heading: "What you share stays yours",
      body: [
        "You own the journeys, journal entries, posts, photos and everything else you create. So that we can run Becoming, you give us permission to store, copy and show it to the people you choose (for example a circle, your partner, or everyone for a public post), and to make the small changes needed to display it, such as resizing a photo. That permission ends when you delete the content or your account, except where others have already shared or replied to it.",
        "Only share what you have the right to share, and nothing that breaks the Community guidelines.",
      ],
    },
    {
      heading: "Using Becoming well",
      body: [
        "Follow the Community guidelines. Don't misuse Becoming: no breaking in, scraping, automated accounts, spreading viruses, getting around blocks or limits, or using it for anything illegal.",
      ],
    },
    {
      heading: "When we step in",
      body: [
        "We, and the moderators of each Growth Circle, may remove content, limit features, mute, warn, suspend or close accounts that break these terms or the guidelines, or that put people at risk. Where we can, we'll tell you what happened and why. If you think we got it wrong, write to {email}.",
      ],
    },
    {
      heading: "Becoming AI is not professional advice",
      body: [
        "Becoming AI can help you plan and reflect, but it can be wrong. It isn't medical, mental health, legal or financial advice. Check anything important with a qualified person. If you're in crisis or in danger, contact local emergency services or someone you trust straight away.",
      ],
    },
    {
      heading: "A free service, as it is",
      body: [
        "Becoming is free for now. We work hard to keep it running and your work safe, but we provide it \u201cas it is\u201d: features may change, it may sometimes be slow or unavailable, and we can't promise it will always be free of errors. Download your data from Settings if you want your own copy.",
        "As far as the law allows, we aren't responsible for indirect losses, or for what other members say or do. Nothing in these terms takes away rights you have that the law says can't be taken away.",
      ],
    },
    {
      heading: "Ending things",
      body: [
        "You can stop using Becoming and delete your account at any time. We may close Becoming or an account with reasonable notice, or straight away for serious or repeated breaches of these terms.",
      ],
    },
    {
      heading: "Changes and the law",
      body: [
        "We may update these terms as Becoming grows. We'll change the date at the top and tell you about important changes before they take effect; if you keep using Becoming after that, the new terms apply.",
        "These terms are governed by the laws of the Federal Republic of Nigeria, and the courts of Nigeria will deal with any dispute.",
        "Questions? Write to {email}.",
      ],
    },
  ],
};

const guidelines = {
  title: "Community guidelines",
  intro:
    "Becoming's community is for people working on who they're becoming. Everyone is somewhere on their path. These guidelines keep it a place where people feel safe to share honestly, including the days that didn't go to plan.",
  sections: [
    {
      heading: "Encourage, don't judge",
      body: [
        [
          "Cheer people on. Small steps count, and so does starting again.",
          "Give advice kindly and only when it's wanted. Share what worked for you rather than telling people what they should do.",
          "Disagree with ideas, not people.",
        ],
      ],
    },
    {
      heading: "Respect people and their privacy",
      body: [
        [
          "No harassment, bullying, threats, or hate against anyone for who they are, including their ethnicity, religion, gender, disability, age or background.",
          "Don't share other people's private information, messages or photos without their permission.",
          "Don't pretend to be someone else.",
          "If someone blocks you, declines your request or ends a partnership, let them go.",
        ],
      ],
    },
    {
      heading: "Keep it real and useful",
      body: [
        [
          "No spam, chain messages or repeated posts.",
          "No selling, advertising, investment or money schemes, or asking members for money, unless a circle's rules clearly allow it.",
          "No scams, fake giveaways or misleading links.",
          "Post in the right place and stay on the topic of a circle.",
        ],
      ],
    },
    {
      heading: "Keep it safe",
      body: [
        [
          "No sexual content, graphic violence, or content that encourages self-harm, eating disorders or dangerous challenges.",
          "Nothing illegal, and nothing that puts anyone at risk.",
          "Be especially careful and respectful with younger members. Adults must never pressure a young person to move a conversation somewhere private or to share personal details or pictures.",
          "If someone may be in danger, encourage them to reach local emergency services or someone they trust, and report it to us.",
        ],
      ],
    },
    {
      heading: "Growth Circles have their own rules too",
      body: [
        "Circle owners can add rules for their circle, and members agree to them when they join. Circle rules can be stricter than these guidelines, never looser.",
      ],
    },
    {
      heading: "If something isn't right",
      body: [
        [
          "Use Report on any post, reply, message, profile or circle. Reports are private: the person isn't told who reported them.",
          "Block anyone you don't want to hear from. They can't message you or see your posts.",
          "Mute a conversation or leave a circle whenever you need to.",
        ],
        "Moderators and our team look at every report. Depending on what happened, they may remove content, warn or mute someone, remove them from a circle, or suspend their account. Serious cases go straight to our team.",
        "You can also write to {email}.",
      ],
    },
  ],
};

export const LEGAL = { privacy, terms, guidelines };
