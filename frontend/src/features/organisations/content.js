// Copy for the organisations page. `short` is the phone wording (ForOrganisationsM.html).

export const DEMO_EMAIL = "atelohor@gmail.com";

export const STEPS = [
  {
    title: "Design your programme",
    body: "Turn your curriculum or development plan into a journey template with milestones and habits.",
    short: "Journey templates with milestones and habits.",
  },
  {
    title: "Invite your people",
    body: "Members join with their own Becoming account and personalise the journey to who they're becoming.",
    short: "Each member personalises their journey.",
  },
  {
    title: "Grow together",
    body: "Each cohort gets its own Growth Circle with weekly check-ins, challenges and mentors.",
    short: "A private Growth Circle per cohort.",
  },
  {
    title: "See progress early",
    body: "Live cohort progress and gentle alerts when someone may need support.",
    short: "Gentle alerts when someone may need support.",
  },
  {
    title: "Report outcomes",
    body: "Export milestone and outcome reports for funders, leadership or accreditation.",
    short: "Exports for funders and leadership.",
  },
];

export const AUDIENCES = [
  {
    title: "Schools and universities",
    body: "Guide students beyond grades: career readiness, study habits and personal development, with tutors who can see progress.",
    short: "Career readiness beyond grades.",
    example: "Become Career-Ready by Graduation",
  },
  {
    title: "Bootcamps and fellowships",
    body: "Replace spreadsheets with live cohort progress, from first lesson to first job.",
    short: "From first lesson to first job.",
    example: "Become a Junior Software Engineer",
  },
  {
    title: "Employers and L&D",
    body: "Connect development plans to daily practice. See skills grow, not just courses completed.",
    short: "Development plans meet daily practice.",
    example: "Become a Confident First-Time Manager",
  },
  {
    title: "Faith communities",
    body: "Support discipleship and personal growth with small groups that check in every week.",
    short: "Small groups that check in weekly.",
    example: "Grow Spiritually Through Daily Practice",
  },
  {
    title: "NGOs and programmes",
    body: "Show funders real outcomes with milestone evidence, collected with consent.",
    short: "Outcome evidence, collected with consent.",
    example: "Become Financially Independent",
  },
  {
    title: "Coaches and mentors",
    body: "Keep every client's journey, check-ins and wins in one place between sessions.",
    short: "Every client's journey in one place.",
    example: "Become a Healthier, Stronger Me",
  },
];

export const PRIVACY_LEVELS = [
  {
    level: "Level 1",
    title: "Programme progress",
    note: "The default when someone joins",
    short: "Default: milestones, check-ins, consistency %",
    items: [
      ["Programme milestones reached", true],
      ["Check-in activity", true],
      ["Habit consistency (as a %)", true],
      ["Evidence and reflections", false],
    ],
  },
  {
    level: "Level 2",
    title: "Plus milestones and evidence",
    note: "If the member chooses",
    short: "If the member chooses",
    items: [
      ["Everything in level 1", true],
      ["Milestone evidence they attach", true],
      ["Public updates", true],
      ["Private journal", false],
    ],
  },
  {
    level: "Level 3",
    title: "Plus chosen reflections",
    note: "Shared one at a time",
    short: "Shared one at a time",
    items: [
      ["Everything in level 2", true],
      ["Reflections they choose to share", true],
      ["Private vision boards", false],
      ["Private messages", false],
    ],
  },
];

export const FEATURES = [
  ["Journey templates", "Reusable programmes with milestones and habits"],
  ["Cohorts", "Group members by intake, class or team"],
  ["Mentor and coach roles", "Assign mentors to groups of members"],
  ["Cohort Growth Circles", "Private circles with weekly check-ins"],
  ["Progress dashboard", "Live progress and early support alerts"],
  ["Becoming AI cohort insights", "Patterns across the cohort, never individual journals"],
  ["Reports and exports", "Outcome reports for funders and leadership"],
  ["Single sign-on", "Members join with your organisation account"],
  ["Admin roles and audit log", "Who changed what, and when"],
];

export const ORG_TYPES = [
  "Bootcamp or fellowship",
  "School or university",
  "Employer",
  "Faith community",
  "NGO or programme",
  "Coach",
];

export const ORG_SIZES = ["Under 50", "50–250", "250–1,000", "1,000+"];
