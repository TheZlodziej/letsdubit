import { Icon } from "../../components/Icon";

/** Host a party: start a lobby, or go back to the one running. */
export function HostView({ hosting, onHost, onOpen }: { hosting: boolean; onHost: () => void; onOpen: () => void }) {
  return (
    <>
      <h1 className="phd">Host a party</h1>
      <div className="page">
        <p>Start a party and share its code. Up to 8 people, you included, can join from the desktop app or a browser.</p>
        <span>
          {hosting
            ? <button type="button" className="btn pri" onClick={onOpen}><Icon name="lobby" />Open the lobby</button>
            : <button type="button" className="btn pri" onClick={onHost}><Icon name="mic" size={14} />Host a party</button>}
        </span>
      </div>
    </>
  );
}
