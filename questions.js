/**
 * IT-PATH // Baza 50 pytań zawodowych
 * Źródło: Information Technology – Career Paths (Second Edition), Books 1–3
 * Struktura: { id, category, book, question, options[4], correct (0-3), explanation }
 */

const QUESTIONS = [
  // =========================================================================
  // KATEGORIA 1: Hardware (7 pytań)
  // =========================================================================
  {
    id: 1,
    category: "Hardware",
    book: 1,
    question: "Which main circuit board connects the CPU, RAM, storage drives, and expansion cards together?",
    options: [
      "Power Supply Unit",
      "Motherboard",
      "Heat sink",
      "Patch panel"
    ],
    correct: 1,
    explanation: "The motherboard is the central printed circuit board that links all core hardware components."
  },
  {
    id: 2,
    category: "Hardware",
    book: 1,
    question: "Why is RAM described as \"volatile memory\"?",
    options: [
      "It overheats quickly without liquid cooling",
      "It permanently stores the operating system",
      "It loses all stored data when power is turned off",
      "It can only be read, never written to"
    ],
    correct: 2,
    explanation: "Volatile memory requires constant electrical power to retain data."
  },
  {
    id: 3,
    category: "Hardware",
    book: 1,
    question: "What is the primary role of a computer's Power Supply Unit (PSU)?",
    options: [
      "To store backup electricity during a blackout",
      "To convert AC power from the wall outlet into low-voltage DC power",
      "To regulate monitor brightness",
      "To boost Wi-Fi signal strength"
    ],
    correct: 1,
    explanation: "A PSU converts alternating current (AC) into direct current (DC) required by internal PC components."
  },
  {
    id: 4,
    category: "Hardware",
    book: 1,
    question: "A technician applies thermal paste between the CPU and the ______ to improve heat transfer.",
    options: [
      "RAM module",
      "Optical drive",
      "Heat sink",
      "CMOS battery"
    ],
    correct: 2,
    explanation: "Thermal paste fills microscopic air gaps so the heat sink can efficiently dissipate CPU heat."
  },
  {
    id: 5,
    category: "Hardware",
    book: 1,
    question: "Which slot on a modern motherboard is primarily used for high-speed expansion cards like a GPU?",
    options: [
      "PCIe",
      "RJ-45",
      "VGA",
      "PS/2"
    ],
    correct: 0,
    explanation: "PCI Express (PCIe) is the standard high-speed serial expansion bus for graphics and network cards."
  },
  {
    id: 6,
    category: "Hardware",
    book: 1,
    question: "What is a major mechanical advantage of an SSD over a traditional HDD?",
    options: [
      "SSDs use spinning magnetic platters for higher speed",
      "SSDs have no moving parts, making them faster and more shock-resistant",
      "SSDs do not require a motherboard connection",
      "SSDs are volatile and clear viruses on reboot"
    ],
    correct: 1,
    explanation: "Solid-State Drives use flash memory chips with no moving mechanical platters or read/write heads."
  },
  {
    id: 7,
    category: "Hardware",
    book: 1,
    question: "A processor's clock speed, which indicates how many cycles it executes per second, is measured in:",
    options: [
      "Gigabytes (GB)",
      "Gigahertz (GHz)",
      "Megabits per second (Mbps)",
      "Dots per inch (DPI)"
    ],
    correct: 1,
    explanation: "Clock speed is measured in Hertz; modern CPUs operate in Gigahertz—billions of cycles per second."
  },

  // =========================================================================
  // KATEGORIA 2: Peripherals (6 pytań)
  // =========================================================================
  {
    id: 8,
    category: "Peripherals",
    book: 1,
    question: "Which of the following devices is strictly classified as an input peripheral?",
    options: [
      "Laser printer",
      "Projector",
      "Barcode scanner",
      "Speakers"
    ],
    correct: 2,
    explanation: "A barcode scanner sends data into the computer, whereas printers, projectors, and speakers output data."
  },
  {
    id: 9,
    category: "Peripherals",
    book: 1,
    question: "In printer and mouse specifications, what does the acronym DPI stand for?",
    options: [
      "Data Processing Interface",
      "Dots Per Inch",
      "Digital Peripheral Input",
      "Direct Port Integration"
    ],
    correct: 1,
    explanation: "DPI measures spatial printing density or optical mouse tracking sensitivity."
  },
  {
    id: 10,
    category: "Peripherals",
    book: 1,
    question: "Unlike an inkjet printer that sprays liquid ink, a laser printer uses a powdered substance called:",
    options: [
      "Carbon paste",
      "Toner",
      "Ribbon",
      "Silicon gel"
    ],
    correct: 1,
    explanation: "Laser printers fuse dry toner powder onto paper using heat and electrostatic charge."
  },
  {
    id: 11,
    category: "Peripherals",
    book: 1,
    question: "A monitor specification says \"144Hz\". What does this value describe?",
    options: [
      "The physical diagonal size of the screen",
      "The number of times the screen refreshes the image per second",
      "The maximum cable length supported",
      "The power consumption in standby mode"
    ],
    correct: 1,
    explanation: "Refresh rate in Hertz indicates how many frames the display can redraw every second."
  },
  {
    id: 12,
    category: "Peripherals",
    book: 1,
    question: "What does the term \"Plug and Play\" (PnP) mean when connecting a new peripheral?",
    options: [
      "The device only works for video games",
      "The OS automatically detects and configures the device with minimal user setup",
      "The device does not need electrical power",
      "The peripheral must be soldered directly to the motherboard"
    ],
    correct: 1,
    explanation: "Plug and Play lets the OS recognize hardware and load appropriate drivers automatically."
  },
  {
    id: 13,
    category: "Peripherals",
    book: 1,
    question: "Which connector carries both uncompressed digital video and multi-channel digital audio over a single cable?",
    options: [
      "VGA",
      "HDMI",
      "RJ-11",
      "Serial RS-232"
    ],
    correct: 1,
    explanation: "HDMI transmits high-definition video and audio together, whereas VGA carries analog video only."
  },

  // =========================================================================
  // KATEGORIA 3: Operating Systems (6 pytań)
  // =========================================================================
  {
    id: 14,
    category: "Operating Systems",
    book: 2,
    question: "Which core component of an operating system directly manages communication between hardware and software?",
    options: [
      "Desktop wallpaper",
      "Kernel",
      "Web browser",
      "Clipboard"
    ],
    correct: 1,
    explanation: "The kernel is the central core of an OS that controls CPU scheduling, memory, and hardware access."
  },
  {
    id: 15,
    category: "Operating Systems",
    book: 1,
    question: "How does a CLI differ from a GUI?",
    options: [
      "A CLI uses text-based commands typed into a terminal, while a GUI uses visual icons and windows",
      "A CLI requires a touchscreen",
      "A GUI cannot run on Linux",
      "A CLI is only used for graphic design"
    ],
    correct: 0,
    explanation: "Command Line Interface relies on typed commands; Graphical User Interface uses windows, icons, and pointers."
  },
  {
    id: 16,
    category: "Operating Systems",
    book: 1,
    question: "You installed a new graphics card, but the screen resolution is stuck at 800×600. What software is likely missing or outdated?",
    options: [
      "Spreadsheet software",
      "Device driver",
      "Antivirus definition",
      "Email client"
    ],
    correct: 1,
    explanation: "A device driver translates generic OS instructions into commands specific to a hardware device."
  },
  {
    id: 17,
    category: "Operating Systems",
    book: 2,
    question: "What is the purpose of the POST (Power-On Self-Test) run by the BIOS/UEFI when a computer boots?",
    options: [
      "To post error logs to social media",
      "To check if essential hardware like RAM, CPU, and video works before loading the OS",
      "To defragment the hard drive",
      "To update installed web browsers"
    ],
    correct: 1,
    explanation: "POST performs a quick hardware diagnostic check at startup before handing control to the bootloader."
  },
  {
    id: 18,
    category: "Operating Systems",
    book: 2,
    question: "When physical RAM becomes full, the operating system temporarily moves inactive data to a section of the storage drive called:",
    options: [
      "Cache memory",
      "Virtual memory (paging file / swap)",
      "ROM chip",
      "Optical buffer"
    ],
    correct: 1,
    explanation: "Virtual memory extends available RAM capacity using disk space, though at lower speed."
  },
  {
    id: 19,
    category: "Operating Systems",
    book: 2,
    question: "Dividing a single physical hard drive into separate logical sections (such as C: and D:) is known as:",
    options: [
      "Partitioning",
      "Overclocking",
      "Phishing",
      "Rendering"
    ],
    correct: 0,
    explanation: "Partitioning splits a storage drive into independent logical volumes that the OS manages separately."
  },

  // =========================================================================
  // KATEGORIA 4: Networks (7 pytań)
  // =========================================================================
  {
    id: 20,
    category: "Networks",
    book: 1,
    question: "A network connecting computers within a single school building or office is called a:",
    options: [
      "WAN",
      "LAN",
      "VPN",
      "ISP"
    ],
    correct: 1,
    explanation: "A Local Area Network covers a limited geographical area like a home, office, or school."
  },
  {
    id: 21,
    category: "Networks",
    book: 2,
    question: "Which networking device forwards data packets between different networks (for example, between a local LAN and the Internet)?",
    options: [
      "Repeater",
      "Router",
      "Patch cable",
      "Modem splitter"
    ],
    correct: 1,
    explanation: "A router operates at Layer 3, using IP addresses to route traffic between separate networks."
  },
  {
    id: 22,
    category: "Networks",
    book: 2,
    question: "Why is a network switch more efficient than an old network hub?",
    options: [
      "A switch broadcasts every packet to all ports simultaneously",
      "A switch sends frames only to the specific destination port based on MAC addresses",
      "A switch does not require Ethernet cables",
      "A switch replaces the need for an ISP"
    ],
    correct: 1,
    explanation: "Switches learn MAC addresses and direct traffic strictly to the intended port, reducing collisions."
  },
  {
    id: 23,
    category: "Networks",
    book: 2,
    question: "What is the main function of DNS (Domain Name System)?",
    options: [
      "Encrypting Wi-Fi passwords",
      "Translating human-readable domain names into numerical IP addresses",
      "Blocking spam emails",
      "Measuring internet upload speed"
    ],
    correct: 1,
    explanation: "DNS acts like the internet's phonebook, resolving names like example.com to IP addresses."
  },
  {
    id: 24,
    category: "Networks",
    book: 2,
    question: "Which protocol automatically assigns IP addresses, subnet masks, and default gateways to devices joining a network?",
    options: [
      "HTTP",
      "FTP",
      "DHCP",
      "SMTP"
    ],
    correct: 2,
    explanation: "Dynamic Host Configuration Protocol automates IP configuration so admins don't assign addresses manually."
  },
  {
    id: 25,
    category: "Networks",
    book: 2,
    question: "In network performance, what is the difference between bandwidth and latency?",
    options: [
      "Bandwidth is maximum data capacity per second; latency is the delay it takes for data to travel",
      "Bandwidth measures cable length; latency measures Wi-Fi encryption",
      "Both terms mean the exact same thing",
      "Latency is measured in Mbps; bandwidth is measured in milliseconds"
    ],
    correct: 0,
    explanation: "High bandwidth means more data fits through the pipe; low latency means packets arrive faster."
  },
  {
    id: 26,
    category: "Networks",
    book: 2,
    question: "Why is fiber-optic cabling preferred over copper twisted-pair (UTP) for long-distance backbone links?",
    options: [
      "It is cheaper to terminate with RJ-45 plugs",
      "It transmits data using light pulses, offering higher speed and immunity to electromagnetic interference",
      "It carries high-voltage AC power to routers",
      "It bends easily at sharp 90-degree angles without breaking"
    ],
    correct: 1,
    explanation: "Fiber optics use light instead of electrical signals, preventing EMI and signal loss over long distances."
  },

  // =========================================================================
  // KATEGORIA 5: Databases (6 pytań)
  // =========================================================================
  {
    id: 27,
    category: "Databases",
    book: 2,
    question: "In a relational database table, what is the purpose of a Primary Key?",
    options: [
      "To encrypt the entire database file",
      "To uniquely identify each record (row) in the table",
      "To store the administrator's login password",
      "To delete duplicate tables automatically"
    ],
    correct: 1,
    explanation: "A primary key ensures every row has a unique, non-null identifier."
  },
  {
    id: 28,
    category: "Databases",
    book: 2,
    question: "Which database element creates a link between two different tables in a relational database?",
    options: [
      "Foreign Key",
      "Index file",
      "Text string",
      "Backup log"
    ],
    correct: 0,
    explanation: "A foreign key in one table references the primary key of another table to establish a relationship."
  },
  {
    id: 29,
    category: "Databases",
    book: 2,
    question: "In SQL, which statement is used to retrieve specific data from a database table?",
    options: [
      "REMOVE",
      "SELECT",
      "COMPILE",
      "BOOT"
    ],
    correct: 1,
    explanation: "The SELECT statement queries and fetches specified columns and rows from one or more tables."
  },
  {
    id: 30,
    category: "Databases",
    book: 2,
    question: "In database terminology, a single row representing one complete entity (e.g., one student's details) is called a ______, while a column is a ______.",
    options: [
      "field / record",
      "record / field",
      "query / schema",
      "macro / table"
    ],
    correct: 1,
    explanation: "Each row is a record/tuple; each vertical column storing one attribute is a field."
  },
  {
    id: 31,
    category: "Databases",
    book: 3,
    question: "What is the main goal of database normalization?",
    options: [
      "Making the database file larger for backups",
      "Reducing data redundancy and improving data integrity",
      "Converting SQL tables into plain text files",
      "Disabling user permissions"
    ],
    correct: 1,
    explanation: "Normalization structures tables cleanly to eliminate duplicated data and update anomalies."
  },
  {
    id: 32,
    category: "Databases",
    book: 2,
    question: "Software such as MySQL, PostgreSQL, or Oracle used to create, query, and manage databases is known as a:",
    options: [
      "BIOS",
      "DBMS",
      "CMS",
      "VPN"
    ],
    correct: 1,
    explanation: "DBMS stands for Database Management System."
  },

  // =========================================================================
  // KATEGORIA 6: Software & Programming (6 pytań)
  // =========================================================================
  {
    id: 33,
    category: "Software",
    book: 2,
    question: "What is the defining characteristic of open-source software?",
    options: [
      "It can never be used by commercial companies",
      "Its source code is publicly available to view, modify, and distribute under its license",
      "It runs without an operating system",
      "It never contains software bugs"
    ],
    correct: 1,
    explanation: "Open-source licenses grant access to the underlying source code for inspection and modification."
  },
  {
    id: 34,
    category: "Software",
    book: 3,
    question: "How does a compiler differ from an interpreter?",
    options: [
      "A compiler translates the entire source code into machine code before execution; an interpreter translates and runs it line by line",
      "A compiler only checks spelling in Word documents",
      "An interpreter converts hardware into software",
      "A compiler deletes comments permanently from the IDE"
    ],
    correct: 0,
    explanation: "Compilers build an executable binary ahead of time, whereas interpreters execute code step by step."
  },
  {
    id: 35,
    category: "Software",
    book: 3,
    question: "What does an IDE (Integrated Development Environment) provide to programmers?",
    options: [
      "A single application combining a code editor, debugger, and build/compiler tools",
      "An external hard drive for code storage",
      "A network switch for office servers",
      "An automatic website hosting service"
    ],
    correct: 0,
    explanation: "IDEs like Visual Studio or IntelliJ bundle editing, debugging, and compiling into one workspace."
  },
  {
    id: 36,
    category: "Software",
    book: 3,
    question: "The process of locating, analyzing, and fixing defects or errors in computer code is called:",
    options: [
      "Overclocking",
      "Debugging",
      "Formatting",
      "Bootstrapping"
    ],
    correct: 1,
    explanation: "Debugging involves tracing program execution to identify and resolve software bugs."
  },
  {
    id: 37,
    category: "Software",
    book: 3,
    question: "Accessing applications like Google Workspace or Microsoft 365 over the internet on a subscription basis is an example of:",
    options: [
      "SaaS (Software as a Service)",
      "BIOS firmware",
      "Local area storage",
      "Optical media"
    ],
    correct: 0,
    explanation: "SaaS delivers cloud-hosted software directly via a browser without local installation."
  },
  {
    id: 38,
    category: "Software",
    book: 2,
    question: "Developers release a small piece of software called a ______ to quickly fix a security vulnerability or bug in an existing program.",
    options: [
      "Patch",
      "Blueprint",
      "Partition",
      "Macro"
    ],
    correct: 0,
    explanation: "A patch updates existing compiled software to close security holes or resolve glitches."
  },

  // =========================================================================
  // KATEGORIA 7: Security (6 pytań)
  // =========================================================================
  {
    id: 39,
    category: "Security",
    book: 2,
    question: "An attacker sends a deceptive email pretending to be a bank, urging the user to click a link and enter their password. What attack is this?",
    options: [
      "Defragmentation",
      "Phishing",
      "Load balancing",
      "Caching"
    ],
    correct: 1,
    explanation: "Phishing uses fraudulent messages masquerading as trusted organizations to steal credentials."
  },
  {
    id: 40,
    category: "Security",
    book: 2,
    question: "What is the primary role of a firewall in a computer network?",
    options: [
      "Cooling down overheating server racks",
      "Monitoring and filtering incoming and outgoing traffic based on security rules",
      "Compressing video files for faster upload",
      "Managing printer queues"
    ],
    correct: 1,
    explanation: "A firewall acts as a barrier that permits or blocks network packets according to defined policies."
  },
  {
    id: 41,
    category: "Security",
    book: 3,
    question: "Which type of malware encrypts a victim's files and demands payment in exchange for the decryption key?",
    options: [
      "Adware",
      "Ransomware",
      "Spyware",
      "Keylogger"
    ],
    correct: 1,
    explanation: "Ransomware locks access to files or systems via encryption until a ransom is paid."
  },
  {
    id: 42,
    category: "Security",
    book: 3,
    question: "Converting readable plaintext data into an unreadable ciphertext format so unauthorized parties cannot read it is called:",
    options: [
      "Compression",
      "Encryption",
      "Emulation",
      "Indexing"
    ],
    correct: 1,
    explanation: "Encryption protects data confidentiality both at rest and in transit across networks."
  },
  {
    id: 43,
    category: "Security",
    book: 3,
    question: "What happens during a DDoS (Distributed Denial of Service) attack?",
    options: [
      "A single user forgets their login password",
      "Multiple compromised systems flood a target server with traffic to make it unavailable",
      "An admin updates the DNS records",
      "A hard drive runs out of free space"
    ],
    correct: 1,
    explanation: "A DDoS attack overwhelms bandwidth or server resources using a botnet of distributed machines."
  },
  {
    id: 44,
    category: "Security",
    book: 3,
    question: "Manipulating people psychologically into revealing confidential information or granting physical access is known as:",
    options: [
      "Social engineering",
      "Hardware virtualization",
      "Packet sniffing",
      "Data mining"
    ],
    correct: 0,
    explanation: "Social engineering exploits human trust rather than technical software vulnerabilities."
  },

  // =========================================================================
  // KATEGORIA 8: Help Desk & Client Communication (6 pytań)
  // =========================================================================
  {
    id: 45,
    category: "Help Desk",
    book: 1,
    question: "A user calls the Help Desk saying, \"My computer won't work!\" What should be the technician's FIRST troubleshooting step?",
    options: [
      "Immediately replace the motherboard",
      "Ask targeted questions to gather details and identify the exact symptoms",
      "Tell the user to buy a new PC",
      "Reinstall the operating system right away"
    ],
    correct: 1,
    explanation: "Effective troubleshooting always begins with gathering information and defining the problem clearly."
  },
  {
    id: 46,
    category: "Help Desk",
    book: 2,
    question: "When a Tier 1 Help Desk technician cannot resolve a complex server outage, what should they do with the support ticket?",
    options: [
      "Delete the ticket silently",
      "Escalate the ticket to Tier 2 or Tier 3 specialists with detailed notes",
      "Ask the client to fix the server themselves",
      "Leave the ticket open without updates"
    ],
    correct: 1,
    explanation: "Escalation passes an unresolved issue to higher-level support along with all diagnostic steps already taken."
  },
  {
    id: 47,
    category: "Help Desk",
    book: 3,
    question: "What does an SLA (Service Level Agreement) define between an IT provider and a client?",
    options: [
      "The brand of keyboards used in the office",
      "The agreed standards for service uptime, response times, and issue resolution",
      "The salary of junior programmers",
      "The layout of the company website"
    ],
    correct: 1,
    explanation: "An SLA sets measurable commitments such as maximum response time and guaranteed availability."
  },
  {
    id: 48,
    category: "Help Desk",
    book: 1,
    question: "Which sentence is the MOST professional way to ask a frustrated client for an error code?",
    options: [
      "\"You obviously clicked the wrong thing—what does it say?\"",
      "\"Could you please read me the exact error message displayed on your screen?\"",
      "\"Just read the popup faster, I'm busy.\"",
      "\"Why didn't you write down the hex dump?\""
    ],
    correct: 1,
    explanation: "Polite, calm, and blame-free phrasing keeps the client cooperative and speeds up diagnosis."
  },
  {
    id: 49,
    category: "Help Desk",
    book: 2,
    question: "Choose the best phrase to request permission before taking control of a client's computer over the network:",
    options: [
      "\"I'm already inside your desktop, don't touch the mouse.\"",
      "\"With your permission, may I initiate a remote desktop session to inspect the settings?\"",
      "\"Give me your admin password right now.\"",
      "\"Let me hack into your laptop for a second.\""
    ],
    correct: 1,
    explanation: "Always obtain explicit user consent before initiating a remote support connection."
  },
  {
    id: 50,
    category: "Help Desk",
    book: 3,
    question: "When explaining a technical fix to a non-technical customer, a good Help Desk specialist should:",
    options: [
      "Use as many obscure acronyms as possible to sound smart",
      "Avoid unnecessary technical jargon and explain the solution in plain, clear English",
      "Send them a 50-page RFC protocol specification",
      "Refuse to explain what caused the issue"
    ],
    correct: 1,
    explanation: "Translating technical concepts into plain language builds trust and helps clients prevent future issues."
  }
];
