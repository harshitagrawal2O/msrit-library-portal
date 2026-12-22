/**
 * Content of the home page, taken from the library's public site (msritlibrary.org) and the approved "Heritage Indigo"
 * design. Facts only: nothing here is invented. Internal links use the original page addresses of msritlibrary.org.
 * Opening hours of the regular days, the catalogue address and the remote-access address come from the site settings,
 * the rest is below.
 */

export const img = (id: string) => `/img/${id}.webp`;

/** Images in /public/img. The first four share their file with the pictures the site editor already knows. */
export const photos = {
  crest: "/img/logo.webp",
  wordmarkLight: "/img/wordmark-light.webp",
  hero: "/img/site-hero.webp",
  building: "/img/site-building.webp",
};

export const external = {
  questionPapers: "https://msrit-question-papers.vercel.app/",
  handbook: "https://heyzine.com/flip-book/6ab95353bc.html",
  shodhganga: "https://shodhganga.inflibnet.ac.in/handle/10603/448987?subject_page=1",
  msrit: "https://www.msrit.edu/",
  /** The live chatbot (Sathne) runs on this site. */
  sathne: "https://msrit-library.vercel.app",
  printJournals: "https://www.msritlibrary.org/_files/ugd/438beb_2633257fc35c46f89b8741960647d759.pdf",
};

export const identity = {
  descriptor: "Library & Information Centre",
  founded: 1962,
  city: "Bengaluru",
};

/** Names of the icons in `home/icons.tsx`. */
export type IconName =
  | "book" | "globe" | "file" | "message" | "newspaper" | "layers" | "sparkles" | "cpu" | "list" | "database"
  | "code" | "briefcase" | "target" | "video" | "lightbulb" | "landmark" | "graduation";

/** The hours that the settings do not hold: the circulation counter and the examination period. */
export const hours = {
  exam: [
    { days: "Monday – Friday", time: "8:00 AM – 11:00 PM" },
    { days: "Saturday", time: "8:00 AM – 9:00 PM" },
    { days: "Sunday", time: "9:00 AM – 9:00 PM" },
  ],
  circulation: [
    { days: "Monday – Saturday", time: "9:00 AM – 6:00 PM" },
    { days: "Sunday", time: "9:00 AM – 2:00 PM" },
  ],
  /** Regular days in minutes after midnight by weekday (0 = Sunday). Used when the settings text cannot be read. */
  fallbackSchedule: { 0: [540, 990], 1: [480, 1260], 2: [480, 1260], 3: [480, 1260], 4: [480, 1260], 5: [480, 1260], 6: [480, 1260] } as Record<number, [number, number]>,
};

export const libraries = [
  { name: "MSRIT Main Library", location: "ESB-II, 4th Level", disciplines: "Civil, Mechanical, Chemical, Industrial Engineering & Management, Biotechnology", area: 791.84, seats: 538, systems: 60 },
  { name: "Unit II Library", location: "LHC-II, 2nd Level", disciplines: "CSE, ISE, Instrumentation, Medical Electronics, ECE, EEE, Telecom, AI & ML, AI & DS, Cyber Security", area: 495.83, seats: 538, systems: 61 },
  { name: "Unit III – Apex Library", location: "Apex Block, 5th Level", disciplines: "Exclusive for first-year UG: Mathematics, Chemistry, Physics, basic engineering & humanities", area: 200.94, seats: 64, systems: 2 },
  { name: "MCA Library", location: "Apex Block, 2nd Level", disciplines: "MCA books, journals & magazines", area: 84.82, seats: 35, systems: 3 },
  { name: "Architecture Library", location: "ADS Block, 3rd Level", disciplines: "Architecture books, journals & magazines", area: 88.42, seats: 45, systems: 3 },
  { name: "MBA Library", location: "ESB-II, 5th Level", disciplines: "MBA books, journals & magazines", area: 100.01, seats: 45, systems: 3 },
];

export const stats = [
  { value: "1962", label: "Library opened" },
  { value: "6", label: "Libraries on campus" },
  { value: "1,265", label: "Reading seats" },
  { value: "1,762 m²", label: "Carpet area" },
  { value: "50", label: "Recent MSRIT papers listed" },
  { value: "800+", label: "Databases, journals and tools in the Resource Finder" },
];

/** Services and best practices. */
export const services: { title: string; note?: string; href: string; icon: IconName }[] = [
  { title: "Gateway to News of the Day", href: "/newspaperclippings", icon: "newspaper" },
  { title: "Coursepacks", note: "Study materials", href: "/course-packs", icon: "layers" },
  { title: "Articles of the Month", href: "/articles-of-the-month", icon: "sparkles" },
  { title: "Technology Innovations", href: "/technology-innovations", icon: "cpu" },
  { title: "SCI Indexed Journals", href: "/scopus-indexed-journals", icon: "list" },
  { title: "Open Data Portals", href: "/open-data-portals", icon: "database" },
  { title: "Source Code Repositories", href: "/source-code-repositories", icon: "code" },
  { title: "Business Case Studies", href: "/business-case-studies", icon: "briefcase" },
  { title: "Placement Guidance", href: "/placement-guidance", icon: "target" },
  { title: "MSRIT e-Learning", note: "Impartus", href: "/msrit-e-learning", icon: "video" },
  { title: "MSRIT Innovations", href: "/svce-innovations", icon: "lightbulb" },
  { title: "Newspapers & Magazines", href: "/msrit-at-news", icon: "book" },
  { title: "Funding Agencies", href: "/fundig-agencies", icon: "landmark" },
  { title: "Competitive Exams", note: "STEPS", href: "/competitive-exam-materials", icon: "graduation" },
];

export const resources = [
  { title: "Open Online Courses", href: "/open-online-courses", image: img("d37d19_cc7646b9b797483385eb14c080f615db"), body: "MOOCs with filmed lectures, readings and problem sets, open to anyone on the web." },
  { title: "National Digital Library", href: "https://ndl.iitkgp.ac.in/", image: img("438beb_f7f8d228bec844e093e4502c6987b147"), body: "A virtual repository of textbooks, articles, videos, audiobooks and lectures." },
  { title: "VTU e-Learning Centre", href: "http://elearning.vtu.ac.in/", image: img("d37d19_66f50afe9d524b42bfd861f19b092655"), body: "Distance education and training for VTU students and faculty." },
  { title: "Khan Academy", href: "https://www.khanacademy.org/", image: img("438beb_225595fbedf848a8bb471c0604b705bd"), body: "Short video lessons with practice exercises, from a non-profit founded in 2008." },
  { title: "Shodhganga", href: external.shodhganga, image: img("438beb_a1350c9bb63c445ab5c812abd97634ad"), body: "INFLIBNET's open-access repository of Ph.D. theses from Indian researchers." },
  { title: "NPTEL Course Materials", href: "https://nptel.ac.in/courses", image: img("d37d19_187c44b2e8904edb8ef2f8965ada7cc2"), body: "The largest online repository of engineering and science courses." },
];

export type Person = { name: string; role: string; qualifications?: string; photo: string };
export const chiefLibrarian: Person = { name: "Dr. K. R. Mulla", role: "Chief Librarian", photo: img("438beb_e10a597a7e554340b59b43fb73b0f33f") };
export const advisor: Person = { name: "Prof. P. V. Konnur", role: "Advisor, LIS", photo: img("438beb_cd5946a58d7d4746bf0393f0fd0cc1ae") };
export const team: Person[] = [
  { name: "Dr. A. G. Kotreshappa", qualifications: "M.L.I.Sc., M.Phil., Ph.D.", role: "Deputy Librarian", photo: img("d37d19_a36634ad4c46443382da62aed23ac152") },
  { name: "Dr. B. Vinod Kumar", qualifications: "M.L.I.Sc., M.Phil., Ph.D.", role: "Deputy Librarian", photo: img("d37d19_e56fb05fe0be46d393b8a4ac9eb4e394") },
  { name: "Mr. Bhaskara Reddy M", qualifications: "M.L.I.Sc., M.Phil., K-SET", role: "Assistant Librarian", photo: img("438beb_a31957c04f0b49b5acbc31d8bbebb4b0") },
  { name: "Mr. Venkatesh K", qualifications: "M.L.I.Sc.", role: "Assistant Librarian", photo: img("d37d19_87553709f22c446eafaab579542ca15f") },
];

export const testimonial = {
  quote:
    "The MSRIT Library has been an indispensable part of my academic journey. Whether I'm diving deep into technical papers or exploring interdisciplinary insights, I always find the resources I need. The remote access feature is a game-changer, especially during crunch times.",
  name: "Souhadra Shrivastava",
  role: "IEEE Sensors Council Chair 2024, Library Committee (2023 – 2025)",
};

/** Announcement tiles in the orange bar, used when the library has no current news items. */
export const highlights = [
  { title: "New arrivals", body: "Latest books, journals and magazines", href: "/new-arrivals" },
  { title: "KCET resources", body: "Road map, syllabus, quizzes", href: "/kcet" },
  { title: "COMEDK", body: "Official COMEDK portal", href: "https://www.comedk.org/" },
  { title: "Print journals list", body: "Current subscriptions (PDF)", href: external.printJournals },
];

export const sathneAsks = ["Is the library open now?", "Find books on machine learning", "Where can I find previous question papers?", "ಗ್ರಂಥಾಲಯ ಯಾವಾಗ ತೆರೆದಿರುತ್ತದೆ?"];
