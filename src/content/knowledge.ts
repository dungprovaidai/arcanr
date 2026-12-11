/**
 * Dimension 03 — The Archive. A constellation of topics. Each node is a symbol in space and each
 * link an energy thread between related ideas. The summaries are neutral, general descriptions of
 * the topics themselves — edit the set so the constellation reflects what you actually explore.
 */
export type Domain = "ai" | "tech" | "code" | "create";

export interface DomainInfo {
  label: string;
  /** Accent of the domain, 0..1 rgb. */
  color: [number, number, number];
}

export const domains: Record<Domain, DomainInfo> = {
  ai: { label: "Artificial Intelligence", color: [0.55, 0.62, 1.0] },
  tech: { label: "Technology", color: [0.28, 0.92, 0.85] },
  code: { label: "Programming", color: [1.0, 0.7, 0.26] },
  create: { label: "Creative Exploration", color: [1.0, 0.45, 0.58] },
};

export interface KnowledgeNode {
  id: string;
  label: string;
  domain: Domain;
  summary: string;
  /** Ids of related nodes. Links are symmetric; list each pair once. */
  links: string[];
}

export const knowledge: KnowledgeNode[] = [
  { id: "ml", label: "Machine Learning", domain: "ai", summary: "Systems that improve at a task by finding patterns in data instead of following hand-written rules.", links: ["nn", "data", "python", "algo"] },
  { id: "nn", label: "Neural Networks", domain: "ai", summary: "Layered, differentiable function approximators trained by gradient descent.", links: ["llm", "cv", "gpu"] },
  { id: "llm", label: "Language Models", domain: "ai", summary: "Models that predict and generate text, and increasingly act as general interfaces to software.", links: ["agents", "typo", "ts"] },
  { id: "cv", label: "Computer Vision", domain: "ai", summary: "Teaching machines to interpret images and video: detection, segmentation, depth, generation.", links: ["gpu", "genart"] },
  { id: "agents", label: "Agents", domain: "ai", summary: "Programs that perceive, plan and act toward goals, often by calling tools in a loop.", links: ["arch", "cloud"] },

  { id: "web", label: "The Web Platform", domain: "tech", summary: "Browsers as a universal runtime: HTML, CSS, JavaScript, WebGL and the open standards beneath them.", links: ["ts", "gpu", "interact", "cloud"] },
  { id: "gpu", label: "GPU & Graphics", domain: "tech", summary: "Massively parallel hardware and the rendering techniques that turn math into light.", links: ["glsl", "proc"] },
  { id: "sys", label: "Systems", domain: "tech", summary: "Operating systems, networks and the machinery that software quietly depends on.", links: ["algo", "cloud"] },
  { id: "cloud", label: "Cloud", domain: "tech", summary: "Elastic, remote infrastructure: compute, storage and services delivered over the network.", links: ["data"] },
  { id: "data", label: "Data", domain: "tech", summary: "Collecting, shaping and storing information so that it can be questioned.", links: ["python"] },

  { id: "ts", label: "TypeScript", domain: "code", summary: "JavaScript with a type system: tooling and safety for large interactive programs.", links: ["arch", "interact"] },
  { id: "python", label: "Python", domain: "code", summary: "A readable general-purpose language that dominates scripting, data and machine learning.", links: ["algo"] },
  { id: "algo", label: "Algorithms", domain: "code", summary: "Precise procedures for solving problems, and the study of what they cost.", links: ["arch"] },
  { id: "glsl", label: "Shaders", domain: "code", summary: "Small programs that run per vertex or per pixel on the GPU, written in GLSL or WGSL.", links: ["proc", "motion"] },
  { id: "arch", label: "Architecture", domain: "code", summary: "How a program is divided, named and connected so that it can keep growing.", links: [] },

  { id: "genart", label: "Generative Art", domain: "create", summary: "Art made from rules, randomness and systems rather than from a single fixed image.", links: ["proc", "motion"] },
  { id: "interact", label: "Interaction", domain: "create", summary: "Designing how a person and a system respond to each other, moment to moment.", links: ["motion", "typo"] },
  { id: "typo", label: "Typography", domain: "create", summary: "The craft of letterforms, rhythm and space that gives words a voice.", links: [] },
  { id: "motion", label: "Motion", domain: "create", summary: "Timing and easing: the choreography that makes things feel alive.", links: ["proc"] },
  { id: "proc", label: "Procedural Worlds", domain: "create", summary: "Places, textures and geometry grown from code instead of modelled by hand.", links: [] },
];
