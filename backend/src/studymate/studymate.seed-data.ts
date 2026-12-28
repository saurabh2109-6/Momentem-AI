export interface SeedTopic {
  slug: string;
  name: string;
  description?: string;
}

export interface SeedSubject {
  slug: string;
  name: string;
  description?: string;
  university?: string;
  course?: string;
  semester?: string;
  topics: SeedTopic[];
}

export interface SeedExam {
  slug: string;
  name: string;
  category: 'COMPETITIVE' | 'UNIVERSITY' | 'CUSTOM';
  description: string;
  university?: string;
  course?: string;
  semester?: string;
  negativeMarkingDefault?: boolean;
  subjects: SeedSubject[];
}

export interface SeedAchievement {
  code: string;
  title: string;
  description: string;
  icon: string;
  xpReward: number;
}

export const STUDYMATE_SEED_EXAMS: SeedExam[] = [
  {
    slug: 'upsc-cse',
    name: 'UPSC CSE',
    category: 'COMPETITIVE',
    description: 'Civil Services Preliminary & Mains Examination (GS & CSAT)',
    negativeMarkingDefault: false,
    subjects: [
      {
        slug: 'indian-polity',
        name: 'Indian Polity',
        description: 'Constitution, governance, rights, and parliamentary institutions',
        topics: [
          { slug: 'constitutional-framework', name: 'Constitutional Framework & Preamble' },
          { slug: 'fundamental-rights-dpsp', name: 'Fundamental Rights & DPSP' },
          { slug: 'parliament-executive', name: 'Parliament, President & Union Executive' },
          { slug: 'judiciary-federalism', name: 'Supreme Court, Judiciary & Federalism' },
          { slug: 'local-governance', name: 'Panchayati Raj & Urban Local Bodies' },
        ],
      },
      {
        slug: 'history',
        name: 'History',
        description: 'Ancient, Medieval, Modern Indian History & Art/Culture',
        topics: [
          { slug: 'indus-vedic', name: 'Indus Valley & Vedic Civilization' },
          { slug: 'maurya-gupta', name: 'Mauryan & Gupta Empires' },
          { slug: 'modern-national-movement', name: 'Indian National Movement (1885-1947)' },
          { slug: 'art-architecture', name: 'Indian Art, Literature & Architecture' },
        ],
      },
      {
        slug: 'geography',
        name: 'Geography',
        description: 'Physical, Indian, and Economic Geography',
        topics: [
          { slug: 'climatology-monsoon', name: 'Climatology & Indian Monsoon Mechanism' },
          { slug: 'indian-drainage', name: 'Himalayan & Peninsular River Systems' },
          { slug: 'geomorphology', name: 'Plate Tectonics & Landforms' },
          { slug: 'soils-resources', name: 'Indian Soils, Agriculture & Minerals' },
        ],
      },
      {
        slug: 'economy',
        name: 'Economy',
        description: 'Macroeconomics, RBI monetary policy, and Indian fiscal architecture',
        topics: [
          { slug: 'monetary-policy-rbi', name: 'RBI & Monetary Policy Instruments' },
          { slug: 'fiscal-policy-budget', name: 'Union Budget, Fiscal Deficit & FRBM' },
          { slug: 'balance-of-payments', name: 'External Sector, Forex & Balance of Payments' },
          { slug: 'inclusive-growth', name: 'Poverty, Inflation & Financial Inclusion' },
        ],
      },
      {
        slug: 'environment',
        name: 'Environment',
        description: 'Ecology, biodiversity conservation, and international treaties',
        topics: [
          { slug: 'biodiversity-protected-areas', name: 'National Parks, Biosphere Reserves & IUCN' },
          { slug: 'climate-conventions', name: 'UNFCCC, CBD, Ramsar & Paris Agreement' },
          { slug: 'environmental-legislation', name: 'Wildlife Protection & Environment Acts' },
        ],
      },
      {
        slug: 'science-and-technology',
        name: 'Science and Technology',
        description: 'Space missions, biotechnology, AI, defense, and public health',
        topics: [
          { slug: 'space-isro', name: 'ISRO Launch Vehicles & Space Missions' },
          { slug: 'biotech-genetics', name: 'CRISPR, Vaccines & Biotechnology' },
          { slug: 'emerging-tech', name: 'Quantum Computing, AI & Semiconductors' },
        ],
      },
      {
        slug: 'current-affairs',
        name: 'Current Affairs',
        description: 'National policies, international relations, and global indices',
        topics: [
          { slug: 'international-groupings', name: 'G20, BRICS, QUAD & UN Institutions' },
          { slug: 'government-schemes', name: 'Flagship Welfare & Infrastructure Schemes' },
        ],
      },
      {
        slug: 'csat',
        name: 'CSAT',
        description: 'Reading comprehension, numeracy, and logical reasoning',
        topics: [
          { slug: 'reading-comprehension', name: 'Inference & Assumption Passages' },
          { slug: 'quantitative-aptitude', name: 'Number System, Percentages & Permutations' },
          { slug: 'logical-reasoning', name: 'Syllogisms & Data Sufficiency' },
        ],
      },
    ],
  },
  {
    slug: 'gate-cse',
    name: 'GATE CSE',
    category: 'COMPETITIVE',
    description: 'Graduate Aptitude Test in Engineering - Computer Science & IT',
    negativeMarkingDefault: false,
    subjects: [
      {
        slug: 'data-structures',
        name: 'Data Structures',
        topics: [
          { slug: 'arrays-linked-lists-stacks', name: 'Stacks, Queues & Linked Lists' },
          { slug: 'trees-bst-avl', name: 'Binary Trees, BST, AVL & Heaps' },
          { slug: 'hashing-tries', name: 'Hashing, Collision Resolution & Tries' },
        ],
      },
      {
        slug: 'algorithms',
        name: 'Algorithms',
        topics: [
          { slug: 'asymptotic-recurrences', name: 'Asymptotic Analysis & Master Theorem' },
          { slug: 'sorting-divide-conquer', name: 'Sorting, Searching & Divide-and-Conquer' },
          { slug: 'greedy-dp', name: 'Greedy Algorithms & Dynamic Programming' },
          { slug: 'graph-algorithms', name: 'BFS, DFS, Shortest Paths & MST' },
        ],
      },
      {
        slug: 'dbms',
        name: 'DBMS',
        topics: [
          { slug: 'er-relational-algebra', name: 'ER Model, Relational Algebra & SQL' },
          { slug: 'normalization', name: 'Functional Dependencies & Normal Forms (1NF-BCNF)' },
          { slug: 'transactions-concurrency', name: 'ACID, Serializability & 2PL' },
          { slug: 'indexing-b-trees', name: 'B-Trees & B+ Tree Indexing' },
        ],
      },
      {
        slug: 'operating-systems',
        name: 'Operating Systems',
        topics: [
          { slug: 'cpu-scheduling', name: 'Processes, Threads & CPU Scheduling' },
          { slug: 'synchronization-deadlocks', name: 'Semaphores, Mutexes & Banker Deadlocks' },
          { slug: 'virtual-memory-paging', name: 'Paging, TLB, Page Replacement & Thrashing' },
          { slug: 'file-systems-disk', name: 'File Allocation & Disk Scheduling' },
        ],
      },
      {
        slug: 'computer-networks',
        name: 'Computer Networks',
        topics: [
          { slug: 'osi-data-link', name: 'Framing, Error Control & CSMA/CD' },
          { slug: 'ip-subnetting-routing', name: 'IPv4/IPv6, CIDR & Distance/Link-State Routing' },
          { slug: 'tcp-udp-congestion', name: 'TCP Flow/Congestion Control & UDP' },
          { slug: 'application-dns-http', name: 'DNS, HTTP, SMTP & TLS Basics' },
        ],
      },
      {
        slug: 'mathematics',
        name: 'Mathematics',
        topics: [
          { slug: 'discrete-logic-sets', name: 'Propositional Logic, Relations & Combinatorics' },
          { slug: 'graph-theory', name: 'Graph Theory, Trees & Chromatic Numbers' },
          { slug: 'linear-algebra', name: 'Matrices, Rank & Eigenvalues' },
          { slug: 'probability-calculus', name: 'Probability Distributions & Calculus' },
        ],
      },
      {
        slug: 'compiler-design',
        name: 'Compiler Design',
        topics: [
          { slug: 'lexical-parsing', name: 'Lexical Analysis, LL(1) & LR(0)/SLR Parsers' },
          { slug: 'sdt-intermediate-code', name: 'Syntax-Directed Translation & Three-Address Code' },
          { slug: 'code-optimization', name: 'Data-Flow Analysis & Loop Optimization' },
        ],
      },
    ],
  },
  {
    slug: 'jee',
    name: 'JEE',
    category: 'COMPETITIVE',
    description: 'Joint Entrance Examination (Main & Advanced) - Physics, Chemistry, Math',
    negativeMarkingDefault: false,
    subjects: [
      {
        slug: 'physics',
        name: 'Physics',
        topics: [
          { slug: 'mechanics-rotational', name: 'Kinematics, Laws of Motion & Rotational Dynamics' },
          { slug: 'electrostatics-magnetism', name: 'Electrostatics, Capacitors & Electromagnetism' },
          { slug: 'optics-modern-physics', name: 'Wave Optics & Dual Nature / Atomic Physics' },
          { slug: 'thermodynamics-waves', name: 'Thermodynamics, KTG & SHM' },
        ],
      },
      {
        slug: 'chemistry',
        name: 'Chemistry',
        topics: [
          { slug: 'physical-equilibrium', name: 'Chemical Thermodynamics, Kinetics & Equilibrium' },
          { slug: 'organic-mechanisms', name: 'GOC, Carbonyls & Stereochemistry' },
          { slug: 'coordination-inorganic', name: 'Chemical Bonding & Coordination Compounds' },
        ],
      },
      {
        slug: 'mathematics',
        name: 'Mathematics',
        topics: [
          { slug: 'calculus-integration', name: 'Limits, Differentiation & Definite Integrals' },
          { slug: 'coordinate-geometry', name: 'Straight Lines, Circles & Conic Sections' },
          { slug: 'algebra-complex-matrices', name: 'Complex Numbers, Matrices & Sequences' },
          { slug: 'vectors-3d-probability', name: 'Vectors, 3D Geometry & Bayes Theorem' },
        ],
      },
    ],
  },
  {
    slug: 'neet',
    name: 'NEET',
    category: 'COMPETITIVE',
    description: 'National Eligibility cum Entrance Test (UG Medical)',
    negativeMarkingDefault: false,
    subjects: [
      {
        slug: 'biology',
        name: 'Biology',
        topics: [
          { slug: 'cell-biomolecules', name: 'Cell Structure, Cell Cycle & Biomolecules' },
          { slug: 'human-physiology', name: 'Circulation, Neural Control & Endocrinology' },
          { slug: 'genetics-biotechnology', name: 'Molecular Basis of Inheritance & Biotech' },
          { slug: 'plant-physiology-ecology', name: 'Photosynthesis, Respiration & Ecosystems' },
        ],
      },
      {
        slug: 'chemistry',
        name: 'Chemistry',
        topics: [
          { slug: 'electrochemistry-solutions', name: 'Solutions, Electrochemistry & Kinetics' },
          { slug: 'biomolecules-organic', name: 'Alcohols, Amines & Biomolecules' },
          { slug: 'p-d-block-elements', name: 'p-Block & d/f-Block Elements' },
        ],
      },
      {
        slug: 'physics',
        name: 'Physics',
        topics: [
          { slug: 'current-electricity', name: 'Current Electricity, Circuits & Magnetism' },
          { slug: 'ray-optics-semiconductors', name: 'Ray Optics, Nuclei & Semiconductor Electronics' },
          { slug: 'gravitation-fluids', name: 'Gravitation & Mechanical Properties of Fluids' },
        ],
      },
    ],
  },
  {
    slug: 'ssc-cgl',
    name: 'SSC CGL',
    category: 'COMPETITIVE',
    description: 'Staff Selection Commission Combined Graduate Level Exam',
    negativeMarkingDefault: false,
    subjects: [
      {
        slug: 'quantitative-aptitude',
        name: 'Quantitative Aptitude',
        topics: [
          { slug: 'percentages-profit-loss', name: 'Percentages, Profit/Loss & SI/CI' },
          { slug: 'trigonometry-geometry', name: 'Triangle Congruence, Circles & Trigonometry' },
          { slug: 'time-speed-algebra', name: 'Time & Work, Speed/Distance & Algebraic Identities' },
        ],
      },
      {
        slug: 'general-intelligence',
        name: 'General Intelligence & Reasoning',
        topics: [
          { slug: 'coding-series-analogy', name: 'Coding-Decoding, Number Series & Analogies' },
          { slug: 'venn-syllogism-puzzles', name: 'Syllogisms, Blood Relations & Non-Verbal Reasoning' },
        ],
      },
      {
        slug: 'english-comprehension',
        name: 'English Comprehension',
        topics: [
          { slug: 'grammar-error-spotting', name: 'Error Spotting, Active/Passive & Direct/Indirect' },
          { slug: 'vocabulary-idioms', name: 'Synonyms, Antonyms, Idioms & Cloze Test' },
        ],
      },
      {
        slug: 'general-awareness',
        name: 'General Awareness',
        topics: [
          { slug: 'static-gk-polity', name: 'Indian Constitution, Geography & History Facts' },
          { slug: 'general-science-awards', name: 'Everyday Science, Books, Sports & Current Affairs' },
        ],
      },
    ],
  },
  {
    slug: 'ssc-chsl',
    name: 'SSC CHSL',
    category: 'COMPETITIVE',
    description: 'Staff Selection Commission Combined Higher Secondary Level',
    negativeMarkingDefault: false,
    subjects: [
      {
        slug: 'quantitative-aptitude',
        name: 'Quantitative Aptitude',
        topics: [
          { slug: 'ratio-averages-mensuration', name: 'Ratios, Averages & 2D/3D Mensuration' },
          { slug: 'data-interpretation', name: 'Bar Graphs, Pie Charts & Tables' },
        ],
      },
      {
        slug: 'reasoning-english',
        name: 'General Intelligence & English',
        topics: [
          { slug: 'mirror-paper-folding', name: 'Non-Verbal Pattern Folding & Matrix Reasoning' },
          { slug: 'sentence-improvement', name: 'Sentence Improvement & Comprehension' },
        ],
      },
    ],
  },
  {
    slug: 'cuet',
    name: 'CUET',
    category: 'COMPETITIVE',
    description: 'Common University Entrance Test (General Test & Domain Subjects)',
    negativeMarkingDefault: false,
    subjects: [
      {
        slug: 'general-test',
        name: 'General Test',
        topics: [
          { slug: 'gk-current-events', name: 'General Knowledge & Current Events' },
          { slug: 'numerical-logical-reasoning', name: 'Mental Ability, Quantitative & Analytical Reasoning' },
        ],
      },
      {
        slug: 'economics-commerce',
        name: 'Economics & Business Studies',
        topics: [
          { slug: 'micro-macro-economics', name: 'Consumer Equilibrium, National Income & Money' },
          { slug: 'management-finance', name: 'Principles of Management & Financial Markets' },
        ],
      },
      {
        slug: 'english-language',
        name: 'English Language',
        topics: [
          { slug: 'comprehension-literary', name: 'Factual/Narrative Passages & Verbal Ability' },
        ],
      },
    ],
  },
  {
    slug: 'banking-exams',
    name: 'Banking Exams',
    category: 'COMPETITIVE',
    description: 'IBPS PO/Clerk, SBI PO & RBI Grade B Aptitude & Awareness',
    negativeMarkingDefault: false,
    subjects: [
      {
        slug: 'reasoning-puzzles',
        name: 'Reasoning Ability',
        topics: [
          { slug: 'seating-arrangements', name: 'Floor, Linear & Circular Seating Puzzles' },
          { slug: 'inequalities-syllogism', name: 'Coded Inequalities, Syllogisms & Input-Output' },
        ],
      },
      {
        slug: 'banking-financial-awareness',
        name: 'Banking & Financial Awareness',
        topics: [
          { slug: 'rbi-regulations-basel', name: 'RBI Functions, Repo Rates, Basel Norms & NPA' },
          { slug: 'digital-payments-upi', name: 'NPCI, UPI, NEFT/RTGS & Financial Inclusion' },
        ],
      },
      {
        slug: 'quantitative-di',
        name: 'Data Interpretation & Quant',
        topics: [
          { slug: 'caselet-di-approximation', name: 'Caselet DI, Number Series & Quadratic Equations' },
        ],
      },
    ],
  },
  {
    slug: 'state-pcs',
    name: 'State PCS',
    category: 'COMPETITIVE',
    description: 'State Public Service Commission Combined Civil Services',
    negativeMarkingDefault: false,
    subjects: [
      {
        slug: 'state-governance-polity',
        name: 'State Polity & Governance',
        topics: [
          { slug: 'governor-legislature', name: 'State Legislature, Governor & High Courts' },
          { slug: 'constitutional-bodies', name: 'State PSC, Finance Commission & Lokayukta' },
        ],
      },
      {
        slug: 'general-studies-state',
        name: 'History, Economy & Geography',
        topics: [
          { slug: 'regional-heritage-economy', name: 'Regional Heritage, Agriculture & Industrial Corridors' },
          { slug: 'indian-polity-history-basics', name: 'National Freedom Struggle & Planning Commissions' },
        ],
      },
    ],
  },
  {
    slug: 'university-semester-exams',
    name: 'University Semester Exams',
    category: 'UNIVERSITY',
    description: 'Semester-wise college preparation (Select University, Course, Semester, Subject & Topic)',
    university: 'General / Multi-University Curriculum',
    course: 'B.Tech / B.Sc / BBA',
    semester: 'Semesters 1-8',
    negativeMarkingDefault: false,
    subjects: [
      {
        slug: 'cs-sem3-data-structures',
        name: 'Data Structures & OOP (Sem 3)',
        university: 'Engineering & CS Universities (AKTU / DU / VTU / Mumbai)',
        course: 'B.Tech CSE / BCA',
        semester: 'Semester 3',
        topics: [
          { slug: 'linked-lists-stacks-queues', name: 'Linked Lists, Infix-to-Postfix & Circular Queues' },
          { slug: 'oops-polymorphism', name: 'Encapsulation, Inheritance & Runtime Polymorphism' },
          { slug: 'trees-graphs-traversal', name: 'BST Traversals, BFS/DFS & Minimum Spanning Trees' },
        ],
      },
      {
        slug: 'cs-sem4-os-dbms',
        name: 'Operating Systems & DBMS (Sem 4)',
        university: 'Engineering & CS Universities (AKTU / DU / VTU / Mumbai)',
        course: 'B.Tech CSE / BCA',
        semester: 'Semester 4',
        topics: [
          { slug: 'process-scheduling-deadlocks', name: 'CPU Scheduling Algorithms & Deadlock Prevention' },
          { slug: 'sql-joins-normalization', name: 'SQL Joins, Subqueries & BCNF Normalization' },
          { slug: 'memory-segmentation-paging', name: 'Paging, Segmentation & Virtual Memory' },
        ],
      },
      {
        slug: 'cs-sem5-cn-se',
        name: 'Computer Networks & Software Engineering (Sem 5)',
        university: 'Engineering & CS Universities (AKTU / DU / VTU / Mumbai)',
        course: 'B.Tech CSE / IT',
        semester: 'Semester 5',
        topics: [
          { slug: 'tcp-ip-congestion', name: 'TCP/IP Model, Three-Way Handshake & Congestion Control' },
          { slug: 'sdlc-agile-testing', name: 'SDLC Models, Agile Scrum & White/Black-Box Testing' },
        ],
      },
      {
        slug: 'cs-sem6-ai-ml',
        name: 'Artificial Intelligence & Machine Learning (Sem 6)',
        university: 'Engineering & CS Universities (AKTU / DU / VTU / Mumbai)',
        course: 'B.Tech CSE / AI-DS',
        semester: 'Semester 6',
        topics: [
          { slug: 'heuristic-search-astar', name: 'Informed Search, A* & Minimax Alpha-Beta Pruning' },
          { slug: 'supervised-ml-eval', name: 'Regression, Decision Trees, SVM & Bias-Variance' },
        ],
      },
    ],
  },
];

export const STUDYMATE_ACHIEVEMENTS: SeedAchievement[] = [
  {
    code: 'FIRST_VICTORY',
    title: 'First Victory',
    description: 'Win your very first real-time multiplayer quiz battle.',
    icon: 'Trophy',
    xpReward: 100,
  },
  {
    code: 'TEN_BATTLES_WON',
    title: '10 Battles Won',
    description: 'Emerge victorious in 10 competitive quiz battles.',
    icon: 'Crown',
    xpReward: 500,
  },
  {
    code: 'HUNDRED_QUESTIONS',
    title: '100 Questions Solved',
    description: 'Solve at least 100 questions across Solo quizzes and Battles.',
    icon: 'Target',
    xpReward: 300,
  },
  {
    code: 'SEVEN_DAY_STREAK',
    title: '7-Day Streak',
    description: 'Maintain an active study streak for 7 consecutive days.',
    icon: 'Flame',
    xpReward: 350,
  },
  {
    code: 'PERFECT_SCORE',
    title: 'Perfect Score',
    description: 'Complete a quiz or battle with 100% accuracy (minimum 5 questions).',
    icon: 'Sparkles',
    xpReward: 250,
  },
  {
    code: 'QUIZ_INITIATE',
    title: 'First Solo Quiz',
    description: 'Complete your first AI-generated Solo Study quiz.',
    icon: 'BookOpen',
    xpReward: 75,
  },
];
