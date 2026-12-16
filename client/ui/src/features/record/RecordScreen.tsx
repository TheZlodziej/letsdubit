// P3 Record for the host dubbing alone (DUB-11). A stub until phase 6.
import type { MicPort, Project, ProjectsPort, TakesPort } from "../../ports";

export interface RecordScreenProps {
  project: Project;
  projects: ProjectsPort;
  takes: TakesPort;
  mic: MicPort;
  /** Finish: back to the Lobby. */
  onDone: () => void;
  onSettings: () => void;
}

export function RecordScreen(_props: RecordScreenProps) {
  return <main className="main" />;
}
