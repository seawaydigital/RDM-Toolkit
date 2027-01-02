import { useState } from 'react';
import {
  Server, Database, Code2, BookOpen, ChevronDown, ChevronRight,
  ExternalLink, Users, Cpu, Cloud, Search, FileText,
  Globe, Zap, ArrowRight, Star, CheckCircle, Info, Terminal,
  FolderOpen, Layers, LayoutDashboard
} from 'lucide-react';
import { INSTITUTION, MAILTO } from '../../data/institutionConfig';

// ── Data ──────────────────────────────────────────────────────────────────

const RDM_TOOLS = [
  {
    id: 'dmp',
    name: 'DMP Assistant',
    icon: FileText,
    color: '#FFC20E',
    tagline: 'Build your Data Management Plan',
    url: 'https://dmp-pgd.ca',
    description: 'A free, bilingual, online tool that walks you through creating a Data Management Plan (DMP) step by step. Includes templates aligned with CIHR, NSERC, and SSHRC requirements.',
    stats: 'Free · bilingual',
    tags: ['Agency-aligned templates', 'Bilingual', 'Free'],
    useCases: [
      'Writing a DMP for a grant application',
      'Updating a DMP as your project evolves',
      'Meeting Tri-Agency RDM policy requirements',
    ],
    bestFor: 'All researchers applying for or holding Tri-Agency funding',
  },
  {
    id: 'frdr',
    name: 'FRDR',
    icon: Upload,
    color: '#3B82F6',
    tagline: 'Deposit large research datasets',
    url: 'https://www.frdr-dfdr.ca',
    description: 'The Federated Research Data Repository (FRDR) is a national, bilingual repository purpose-built for large datasets. Data is curated by staff, preserved long-term, and gets a citable DOI. Deposits are open access (temporary embargoes allowed), so data must be de-identified and publicly shareable.',
    stats: 'Curated · large data',
    tags: ['Large datasets', 'Curation support', 'DOI assignment'],
    useCases: [
      'Depositing a large dataset supporting a publication',
      'Sharing data publicly',
      'Long-term preservation of research outputs',
    ],
    bestFor: 'Researchers with large or complex datasets needing curation support',
  },
  {
    id: 'borealis',
    name: 'Borealis',
    icon: Database,
    color: '#10B981',
    tagline: 'Lakehead\'s institutional data repository',
    url: 'https://borealisdata.ca/dataverse/lakehead',
    description: 'Canada\'s national Dataverse-based repository. Lakehead University has its own institutional collection on Borealis — the recommended starting point for most LU researchers. Self-service deposit, DOI assignment, restricted access, and version control. Free for all LU researchers. Data must be de-identified: Borealis does not accept identifiable data, even behind restricted access.',
    stats: 'LU collection',
    tags: ['Self-service', 'Institutional', 'Restricted access supported'],
    useCases: [
      'Depositing datasets linked to journal publications',
      'Sharing de-identified data publicly or on request',
      'Lakehead researchers depositing under the LU collection',
    ],
    bestFor: 'Researchers wanting quick self-service deposit with institutional branding',
  },
  {
    id: 'lunaris',
    name: 'Lunaris',
    icon: Search,
    color: '#8B5CF6',
    tagline: 'Discover Canadian research data',
    url: 'https://www.lunaris.ca',
    description: 'Canada\'s national data discovery portal. Search across 150+ academic, government, and research repositories by keyword or map location to find datasets relevant to your work.',
    stats: '150+ repositories',
    tags: ['Discovery only', 'Map-based search', 'Cross-repository'],
    useCases: [
      'Finding existing datasets before collecting new data',
      'Literature reviews and secondary analysis',
      'Discovering related data from other Canadian researchers',
    ],
    bestFor: 'Researchers looking to find and reuse existing Canadian datasets',
  },
  {
    id: 'nextcloud',
    name: 'Nextcloud',
    icon: Cloud,
    color: '#0082C9',
    tagline: 'Secure cloud storage & collaboration',
    url: 'https://nextcloud.alliancecan.ca',
    description: 'A national Nextcloud instance hosted by the Alliance — cloud storage on Canadian infrastructure for researchers with an Alliance (CCDB) account. Sync files across devices and share with collaborators. Check your data\'s classification before storing confidential or identifiable data here.',
    stats: '100 GB per user',
    tags: ['Canadian infrastructure', 'File sync & share', 'No institutional VPN needed'],
    useCases: [
      'Storing and sharing active research files during a project',
      'Collaborating with team members at other institutions',
      'Keeping project files on Canadian infrastructure',
    ],
    bestFor: 'Researchers needing secure, collaborative file storage that stays in Canada',
  },
  {
    id: 'globus',
    name: 'Globus',
    icon: Zap,
    color: '#EF4444',
    tagline: 'High-speed large data transfer',
    url: 'https://globus.alliancecan.ca',
    description: 'Globus enables fast, reliable, automated file transfers between HPC systems, campus clusters, lab servers, and laptops — all through a browser interface. The recommended way to upload large datasets to FRDR.',
    stats: 'TB-scale transfers',
    tags: ['Recommended for large FRDR uploads', 'Automated & resumable', 'Cross-institution'],
    useCases: [
      'Uploading large datasets to FRDR for deposit',
      'Transferring data between national clusters and your workstation',
      'Automating recurring data movement between systems',
    ],
    bestFor: 'Any researcher moving large files to/from national HPC or FRDR',
  },
];

function Upload(props) {
  return (
    <svg {...props} xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
      <path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4"/>
      <polyline points="17 8 12 3 7 8"/>
      <line x1="12" y1="3" x2="12" y2="15"/>
    </svg>
  );
}

const ARC_SYSTEMS = [
  {
    name: 'Nibi',
    operator: 'SHARCNET · University of Waterloo',
    type: 'HPC + AI',
    status: 'new',
    specs: '134,400 CPU cores · 288 NVIDIA H100 GPUs · Immersion-cooled',
    note: 'Replaces Graham. Canada\'s first large-scale immersion-cooled supercomputer; its 8-GPU nodes suit large AI models.',
  },
  {
    name: 'Rorqual',
    operator: 'Calcul Québec · École de technologie supérieure, Montréal',
    type: 'HPC',
    status: 'new',
    specs: '137,000 CPU cores · 587 TB RAM · 69 PB disk · 324 GPUs',
    note: 'Replaces the Béluga cluster. General-purpose with AI-optimized GPU nodes.',
  },
  {
    name: 'Fir',
    operator: 'Simon Fraser University · BC DRI Group',
    type: 'HPC',
    status: 'new',
    specs: '~165,000 CPU cores · 640 NVIDIA H100 GPUs · ~50 PB storage',
    note: 'Replaces Cedar. The most powerful academic supercomputer in Canada at launch in 2025.',
  },
  {
    name: 'Trillium',
    operator: 'SciNet · University of Toronto',
    type: 'HPC',
    status: 'new',
    specs: '235,008 CPU cores · 252 NVIDIA H100 GPUs · 29 PB storage',
    note: 'Replaces Niagara and Mist. Built for large parallel jobs; available to all researchers with an Alliance account.',
  },
  {
    name: 'Arbutus',
    operator: 'BC DRI Group / University of Victoria',
    type: 'Cloud (IaaS)',
    status: 'active',
    specs: 'OpenStack-based · Virtual machines + persistent storage',
    note: 'Best for web services, databases, and workloads needing always-on resources.',
  },
  {
    name: 'Narval',
    operator: 'Calcul Québec',
    type: 'HPC',
    status: 'active',
    specs: 'CPU + GPU nodes · General-purpose',
    note: 'Full-featured HPC cluster; available to all eligible Canadian researchers.',
  },
  {
    name: 'Killarney',
    operator: 'Vector Institute / SciNet · University of Toronto',
    type: 'AI / GPU',
    status: 'new',
    specs: '168 nodes × 4 NVIDIA L40s (672 GPUs) + 10 nodes × 8 NVIDIA H100 SXM (80 GPUs)',
    note: 'AI-dedicated cluster built for large-scale machine learning and deep learning workloads. Part of the Pan-Canadian AI Compute Environment (PAICE).',
  },
  {
    name: 'MonarQ',
    operator: 'Calcul Québec · École de technologie supérieure, Montréal',
    type: 'Quantum',
    status: 'active',
    specs: '24-qubit superconducting quantum processor · Integrated with HPC cluster',
    note: 'Built by Anyon Systems. Available free to researchers with an active CCDB account, alongside classical HPC resources.',
  },
];

const ACCESS_TIERS = [
  {
    name: 'Rapid Access Service',
    short: 'RAS',
    color: '#10B981',
    icon: Zap,
    desc: 'Available immediately after creating a free CCDB account. No competition required.',
    includes: ['Modest CPU allocation', 'Project + scratch storage', 'Cloud VM access (Arbutus)', 'Access to all national clusters'],
    ideal: 'Students, new users, small-scale projects, exploratory work',
    url: 'https://alliancecan.ca/en/services/advanced-research-computing/accessing-resources/rapid-access-service',
  },
  {
    name: 'Resource Allocation Competition',
    short: 'RAC',
    color: '#FFC20E',
    icon: Star,
    desc: 'Annual peer-reviewed competition for larger allocations. Two streams.',
    includes: [
      'Resources for Research Groups (RRG) — large compute or storage for research projects',
      'Research Platforms & Portals (RPP) — infrastructure for scientific gateways',
      'Allocations valid for one year; renewable annually',
    ],
    ideal: 'PIs with established projects needing large-scale CPU/GPU/storage',
    url: 'https://alliancecan.ca/en/services/advanced-research-computing/accessing-resources/resource-allocation-competition',
  },
];

const SOFTWARE_AREAS = [
  {
    icon: Code2,
    title: 'Research Software Platforms',
    desc: 'Curated Canadian research software platforms, open-source and publicly funded, covering a wide range of disciplines.',
    link: 'https://www.alliancecan.ca/en/services/research-software',
    linkText: 'Browse platforms',
  },
  {
    icon: Users,
    title: 'Research Software Engineering (RSE) Community',
    desc: 'Programs supporting professional research software engineers at Canadian institutions — best practices, community building, and national coordination.',
    link: 'https://alliancecan.ca/en/services/research-software',
    linkText: 'Learn about RSE',
  },
  {
    icon: BookOpen,
    title: 'Training & Best Practices',
    desc: 'Resources on reproducibility, version control, software citation, and open-source licensing for researchers who write code.',
    link: 'https://alliancecan.ca/en/services/research-software',
    linkText: 'View resources',
  },
  {
    icon: Star,
    title: 'National Research Software Strategy',
    desc: 'The Alliance\'s 2025–2030 plan for research software in Canada, including a new funding program for research software and the teams that sustain it.',
    link: 'https://www.alliancecan.ca/en/latest/news/alliances-new-strategy-research-software-canada',
    linkText: 'Read the strategy',
    highlight: true,
  },
];

const GETTING_STARTED = [
  {
    step: 1,
    title: 'Create a CCDB account',
    detail: 'CCDB is the Alliance\'s account system. One CCDB account gives you the national clusters, cloud and Nextcloud. Faculty can register directly; students and staff must be sponsored by a faculty supervisor. DMP Assistant, Borealis and FRDR use their own sign-in.',
    link: 'https://ccdb.alliancecan.ca/',
    linkText: 'Register at CCDB',
  },
  {
    step: 2,
    title: 'Request access to clusters',
    detail: 'Once your account is approved, most national clusters (Fir, Nibi, Narval, Rorqual, Trillium) are reachable with your CCDB username. A few systems, such as cloud projects on Arbutus, need a separate request — each system\'s page in the technical documentation explains how.',
    link: 'https://ccdb.alliancecan.ca',
    linkText: 'Log in to CCDB',
  },
  {
    step: 3,
    title: 'Get immediate compute resources (RAS)',
    detail: 'Your approved account includes Rapid Access Service — modest CPU, GPU, and storage on all national clusters with no competition required. Enough for most research projects.',
    link: 'https://docs.alliancecan.ca/wiki/Getting_started',
    linkText: 'Getting started guide',
  },
  {
    step: 4,
    title: 'Apply for larger resources (optional)',
    detail: 'If your project needs more CPU, GPU, or storage than RAS provides, apply in the annual Resource Allocation Competition (typically September–November each year).',
    link: 'https://alliancecan.ca/en/services/advanced-research-computing/accessing-resources/resource-allocation-competition',
    linkText: 'RAC information',
  },
  {
    step: 5,
    title: 'Get support from campus experts',
    detail: 'The Alliance has 200+ technical experts at 38 campuses. Contact them via the national helpdesk or ask your institutional RDM team.',
    link: 'https://docs.alliancecan.ca/wiki/Technical_support',
    linkText: 'Contact support',
  },
  {
    step: 6,
    title: 'Build your skills with Explora',
    detail: 'Explora is the Alliance\'s national training portal — browse workshops, online courses, and webinars covering HPC, RDM, research software, and more. Free for all eligible Canadian researchers.',
    link: 'https://explora.alliancecan.ca',
    linkText: 'Browse Explora training',
  },
];

// ── Component ──────────────────────────────────────────────────────────────
export default function DRACServices() {
  const [activeTab, setActiveTab] = useState('rdm');
  const [openRdmTool, setOpenRdmTool] = useState(null);
  const [openSystem, setOpenSystem] = useState(null);

  const tabs = [
    { id: 'rdm',      label: 'Research Data Management', icon: Database },
    { id: 'arc',      label: 'Advanced Research Computing', icon: Server },
    { id: 'software', label: 'Research Software', icon: Code2 },
    { id: 'start',    label: 'Getting Started', icon: Zap },
  ];

  return (
    <div className="drac">

      {/* Hero */}
      <div className="drac-hero">
        <div className="drac-hero-logo">
          <Globe size={28} />
          <span>Digital Research Alliance of Canada</span>
        </div>
        <h1 className="drac-title">Canada's National Research Infrastructure</h1>
        <p className="drac-subtitle">
          The Alliance provides free computing, data, and software services to all
          eligible Canadian researchers. Funded by the Government of Canada.
        </p>
        <div className="drac-stats">
          <div className="drac-stat"><strong>Free</strong><span>for eligible researchers</span></div>
          <div className="drac-stat-div" />
          <div className="drac-stat"><strong>150+</strong><span>repositories in Lunaris</span></div>
          <div className="drac-stat-div" />
          <div className="drac-stat"><strong>200+</strong><span>campus experts</span></div>
          <div className="drac-stat-div" />
          <div className="drac-stat"><strong>38</strong><span>partner institutions</span></div>
        </div>
        <a
          href="https://alliancecan.ca/en"
          target="_blank"
          rel="noopener noreferrer"
          className="drac-hero-link"
        >
          <ExternalLink size={13} />
          alliancecan.ca
        </a>
      </div>

      {/* Tab nav */}
      <div className="drac-tabs">
        {tabs.map(t => {
          const Icon = t.icon;
          return (
            <button
              key={t.id}
              className={`drac-tab${activeTab === t.id ? ' drac-tab--active' : ''}`}
              onClick={() => setActiveTab(t.id)}
            >
              <Icon size={15} />
              {t.label}
            </button>
          );
        })}
      </div>

      {/* ── RDM Tab ── */}
      {activeTab === 'rdm' && (
        <div className="drac-content">
          <p className="drac-content-intro">
            The Alliance provides national platforms that cover every stage of the
            research data lifecycle — from planning and active storage, to deposit, to discovery.
          </p>

          <div className="drac-rdm-grid">
            {RDM_TOOLS.map(tool => {
              const Icon = tool.icon;
              const isOpen = openRdmTool === tool.id;
              return (
                <div key={tool.id} className={`drac-rdm-card${isOpen ? ' drac-rdm-card--open' : ''}`} style={{ '--tool-color': tool.color }}>
                  <button className="drac-rdm-card-header" onClick={() => setOpenRdmTool(isOpen ? null : tool.id)} aria-expanded={isOpen}>
                    <div className="drac-rdm-icon" aria-hidden="true">
                      <Icon size={20} />
                    </div>
                    <div className="drac-rdm-header-text">
                      <strong>{tool.name}</strong>
                      <span>{tool.tagline}</span>
                    </div>
                    <div className="drac-rdm-stat">{tool.stats}</div>
                    <ChevronDown size={16} className={`drac-rdm-chevron${isOpen ? ' drac-rdm-chevron--open' : ''}`} />
                  </button>

                  {isOpen && (
                    <div className="drac-rdm-body">
                      <p className="drac-rdm-desc">{tool.description}</p>
                      <div className="drac-rdm-tags">
                        {tool.tags.map((tag, i) => <span key={i} className="drac-rdm-tag">{tag}</span>)}
                      </div>
                      <div className="drac-rdm-details">
                        <div>
                          <h3>Use cases</h3>
                          <ul>
                            {tool.useCases.map((u, i) => (
                              <li key={i}><CheckCircle size={12} />{u}</li>
                            ))}
                          </ul>
                        </div>
                        <div className="drac-rdm-best-for">
                          <Info size={13} />
                          <span><strong>Best for:</strong> {tool.bestFor}</span>
                        </div>
                      </div>
                      <a href={tool.url} target="_blank" rel="noopener noreferrer" className="drac-rdm-link">
                        Open {tool.name} <ExternalLink size={12} />
                      </a>
                    </div>
                  )}
                </div>
              );
            })}
          </div>

          {/* Sensitive Data Toolkit callout */}
          <div className="drac-sensitive-callout">
            <div className="drac-sensitive-header">
              <Info size={16} />
              <strong>Working with human participant data?</strong>
            </div>
            <p>The Alliance's <strong>Sensitive Data Toolkit</strong> provides practical guidance for researchers collecting personal or identifiable data — including a Human Participant Research Data Risk Matrix, de-identification guidance, and RDM language templates for informed consent forms.</p>
            <a href="https://www.alliancecan.ca/en/our-services/research-data-management/learning-resources/training-resources" target="_blank" rel="noopener noreferrer" className="drac-rdm-link" style={{ marginTop: '8px', display: 'inline-flex' }}>
              View Sensitive Data Toolkit <ExternalLink size={12} />
            </a>
          </div>

          {/* Lifecycle diagram */}
          <div className="drac-lifecycle">
            <h2>Which tool do I use when?</h2>
            <div className="drac-lifecycle-flow">
              {[
                { stage: 'Plan', tool: 'DMP Assistant', color: '#FFC20E' },
                { stage: 'Collect & Manage', tool: 'Nextcloud', color: '#0082C9' },
                { stage: 'Deposit', tool: 'FRDR or Borealis', color: '#3B82F6' },
                { stage: 'Discover', tool: 'Lunaris', color: '#8B5CF6' },
              ].map((item, i, arr) => (
                <div key={i} className="drac-lifecycle-step">
                  <div className="drac-lifecycle-node" style={{ '--lc-color': item.color }}>
                    <span className="drac-lifecycle-stage">{item.stage}</span>
                    <span className="drac-lifecycle-tool">{item.tool}</span>
                  </div>
                  {i < arr.length - 1 && <ArrowRight size={16} className="drac-lifecycle-arrow" />}
                </div>
              ))}
            </div>
          </div>
        </div>
      )}

      {/* ── ARC Tab ── */}
      {activeTab === 'arc' && (
        <div className="drac-content">
          <p className="drac-content-intro">
            The Alliance operates a fleet of national supercomputers and cloud systems available free
            to all eligible Canadian researchers. Access starts the day your CCDB account is approved.
          </p>

          {/* Access tiers */}
          <div className="drac-access-tiers">
            {ACCESS_TIERS.map(tier => {
              const Icon = tier.icon;
              return (
                <div key={tier.short} className="drac-tier-card" style={{ '--tier-color': tier.color }}>
                  <div className="drac-tier-header">
                    <div className="drac-tier-badge">
                      <Icon size={16} />
                      {tier.short}
                    </div>
                    <strong>{tier.name}</strong>
                  </div>
                  <p>{tier.desc}</p>
                  <ul className="drac-tier-includes">
                    {tier.includes.map((item, i) => (
                      <li key={i}><CheckCircle size={12} />{item}</li>
                    ))}
                  </ul>
                  <div className="drac-tier-ideal">
                    <strong>Ideal for:</strong> {tier.ideal}
                  </div>
                  <a href={tier.url} target="_blank" rel="noopener noreferrer" className="drac-tier-link">
                    Learn more <ExternalLink size={12} />
                  </a>
                </div>
              );
            })}
          </div>

          {/* Systems */}
          <h2 className="drac-subsection-title">National Systems</h2>
          <div className="drac-systems-list">
            {ARC_SYSTEMS.map(sys => {
              const isOpen = openSystem === sys.name;
              return (
                <div key={sys.name} className={`drac-system-row${isOpen ? ' drac-system-row--open' : ''}`}>
                  <button className="drac-system-header" onClick={() => setOpenSystem(isOpen ? null : sys.name)} aria-expanded={isOpen}>
                    <div className="drac-system-name-wrap">
                      <strong className="drac-system-name">{sys.name}</strong>
                      {sys.status === 'new' && <span className="drac-system-badge drac-system-badge--new">New</span>}
                      <span className={`drac-system-type drac-system-type--${sys.type === 'Cloud (IaaS)' ? 'cloud' : sys.type === 'Quantum' ? 'quantum' : sys.type === 'AI / GPU' ? 'ai' : 'hpc'}`}>{sys.type}</span>
                    </div>
                    <span className="drac-system-operator">{sys.operator}</span>
                    <ChevronRight size={14} className={`drac-system-chevron${isOpen ? ' drac-system-chevron--open' : ''}`} />
                  </button>
                  {isOpen && (
                    <div className="drac-system-body">
                      <div className="drac-system-specs">
                        <Cpu size={14} />
                        <span>{sys.specs}</span>
                      </div>
                      <p>{sys.note}</p>
                    </div>
                  )}
                </div>
              );
            })}
          </div>

          {/* How clusters work */}
          <h2 className="drac-subsection-title">How clusters work</h2>
          <div className="drac-concepts-grid">
            <div className="drac-concept-card">
              <div className="drac-concept-icon"><Terminal size={18} /></div>
              <h3>SSH Access</h3>
              <p>Log in from any terminal using SSH. Your CCDB password works across all national clusters. A <code>/home</code> directory is created automatically on first login.</p>
              <code className="drac-concept-code">ssh username@narval.alliancecan.ca</code>
            </div>
            <div className="drac-concept-card">
              <div className="drac-concept-icon"><FolderOpen size={18} /></div>
              <h3>Storage: Home / Scratch / Project</h3>
              <p>Each cluster has three spaces accessible from all nodes:</p>
              <ul className="drac-concept-list">
                <li><strong>/home</strong> — small quota, daily backup. For dotfiles and small scripts.</li>
                <li><strong>/scratch</strong> — large, fast, temporary. Files unused for <strong>60+ days are auto-deleted</strong> on the 15th of each month.</li>
                <li><strong>/project</strong> — shared group storage for large datasets and outputs. Not purged.</li>
              </ul>
            </div>
            <div className="drac-concept-card">
              <div className="drac-concept-icon"><Layers size={18} /></div>
              <h3>SLURM Job Scheduler</h3>
              <p>All compute work runs through SLURM — you submit a job script and the scheduler allocates resources. You cannot run jobs directly on the login node.</p>
              <code className="drac-concept-code">sbatch my_job.sh &nbsp;# submit a job<br/>squeue -u $USER &nbsp;# check your jobs</code>
              <p style={{marginTop:'8px', fontSize:'12px', color:'var(--text-muted)'}}>Always set <code>#SBATCH --time=HH:MM:SS</code> — the scheduler uses it to place your job</p>
            </div>
            <div className="drac-concept-card">
              <div className="drac-concept-icon"><Layers size={18} /></div>
              <h3>Environment Modules (Lmod)</h3>
              <p>Software is managed via Lmod modules — nothing is loaded by default to prevent version conflicts. Use <code>module</code> commands to load what you need.</p>
              <code className="drac-concept-code">module avail python &nbsp;# search<br/>module load python/3.11 &nbsp;# load</code>
            </div>
            <div className="drac-concept-card">
              <div className="drac-concept-icon"><LayoutDashboard size={18} /></div>
              <h3>Open OnDemand (No command line needed)</h3>
              <p>A browser-based portal that lets you launch <strong>Jupyter Notebooks</strong>, <strong>RStudio</strong>, and <strong>VS Code</strong> directly on cluster compute nodes — no SSH required.</p>
              <a href="https://docs.alliancecan.ca/wiki/Open_OnDemand" target="_blank" rel="noopener noreferrer" className="drac-concept-link">Open OnDemand guide <ExternalLink size={11} /></a>
            </div>
          </div>

          <div className="drac-arc-note">
            <Info size={15} />
            <p>All national systems are documented at <a href="https://docs.alliancecan.ca" target="_blank" rel="noopener noreferrer" className="drac-inline-link">docs.alliancecan.ca <ExternalLink size={11} /></a> with cluster-specific guides, software stacks, and example job scripts.</p>
          </div>
        </div>
      )}

      {/* ── Software Tab ── */}
      {activeTab === 'software' && (
        <div className="drac-content">
          <p className="drac-content-intro">
            The Alliance's Research Software program treats software as a first-class research output,
            supporting Canadian researchers who create, maintain, or depend on research software.
          </p>
          <div className="drac-software-grid">
            {SOFTWARE_AREAS.map((area, i) => {
              const Icon = area.icon;
              return (
                <div key={i} className={`drac-software-card${area.highlight ? ' drac-software-card--highlight' : ''}`}>
                  <div className="drac-software-icon"><Icon size={20} /></div>
                  <h2>{area.title}</h2>
                  <p>{area.desc}</p>
                  <a href={area.link} target="_blank" rel="noopener noreferrer" className="drac-software-link">
                    {area.linkText} <ExternalLink size={12} />
                  </a>
                </div>
              );
            })}
          </div>

          <div className="drac-software-strategy">
            <h2>National Research Software Strategy 2025–2030</h2>
            <div className="drac-strategy-pillars">
              {[
                { label: 'Capability', desc: 'Advancing the technical quality and sustainability of research software across Canada.' },
                { label: 'Community', desc: 'Building and supporting the research software engineering (RSE) community.' },
                { label: 'Coordination', desc: 'Aligning national efforts, reducing duplication, and establishing shared standards.' },
              ].map((p, i) => (
                <div key={i} className="drac-strategy-pillar">
                  <span className="drac-strategy-num">{i + 1}</span>
                  <div>
                    <strong>{p.label}</strong>
                    <p>{p.desc}</p>
                  </div>
                </div>
              ))}
            </div>
          </div>
        </div>
      )}

      {/* ── Getting Started Tab ── */}
      {activeTab === 'start' && (
        <div className="drac-content">
          <p className="drac-content-intro">
            All services are free to eligible Canadian researchers. Here is how to get up and running.
          </p>

          <div className="drac-start-steps">
            {GETTING_STARTED.map(step => (
              <div key={step.step} className="drac-start-step">
                <div className="drac-start-num">{step.step}</div>
                <div className="drac-start-body">
                  <strong>{step.title}</strong>
                  <p>{step.detail}</p>
                  <a href={step.link} target="_blank" rel="noopener noreferrer" className="drac-start-link">
                    {step.linkText} <ExternalLink size={12} />
                  </a>
                </div>
              </div>
            ))}
          </div>

          {/* Eligibility callout */}
          <div className="drac-eligibility">
            <h2>Who is eligible?</h2>
            <div className="drac-eligibility-grid">
              <div className="drac-elig-card drac-elig-card--yes">
                <CheckCircle size={18} />
                <div>
                  <strong>Full access</strong>
                  <p>Faculty members at Canadian universities (the "PI sponsor" of their group's allocation)</p>
                </div>
              </div>
              <div className="drac-elig-card drac-elig-card--yes">
                <CheckCircle size={18} />
                <div>
                  <strong>Sponsored access</strong>
                  <p>Graduate students, postdocs, and research staff — must be sponsored by a faculty PI</p>
                </div>
              </div>
              <div className="drac-elig-card drac-elig-card--yes">
                <CheckCircle size={18} />
                <div>
                  <strong>External collaborators</strong>
                  <p>International collaborators can be added to projects sponsored by a Canadian PI</p>
                </div>
              </div>
            </div>
          </div>

          {/* Contact */}
          <div className="drac-contact">
            <div className="drac-contact-item">
              <strong>Technical support</strong>
              <a href="mailto:support@tech.alliancecan.ca" className="drac-inline-link">support@tech.alliancecan.ca</a>
            </div>
            <div className="drac-contact-item">
              <strong>Account registration</strong>
              <a href="mailto:accounts@tech.alliancecan.ca" className="drac-inline-link">accounts@tech.alliancecan.ca</a>
            </div>
            <div className="drac-contact-item">
              <strong>Documentation</strong>
              <a href="https://docs.alliancecan.ca" target="_blank" rel="noopener noreferrer" className="drac-inline-link">docs.alliancecan.ca <ExternalLink size={11} /></a>
            </div>
            <div className="drac-contact-item">
              <strong>{INSTITUTION.shortName} RDM support</strong>
              <a href={MAILTO.rdm} className="drac-inline-link">{INSTITUTION.rdmEmail}</a>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
