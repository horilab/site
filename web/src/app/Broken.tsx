// 화면을 열지 못했거나 깨졌을 때 대신 보이는 것: 까닭과 다시 열기

import { Component, type ReactNode } from "react";

import { Notice } from "../ui/Notice";

export function Trouble({ error }: { error: unknown }) {
  return (
    <Notice title="화면을 열지 못했습니다" note={String(error)}>
      <button
        type="button"
        onClick={() => location.reload()}
        className="h-14.5 rounded-full bg-ink px-7 text-lg font-[650] text-on-ink"
      >
        다시 열기
      </button>
    </Notice>
  );
}

interface State {
  error: unknown;
}

export class Broken extends Component<{ children: ReactNode }, State> {
  override state: State = { error: null };

  static getDerivedStateFromError(error: unknown): State {
    return { error };
  }

  override render() {
    const { error } = this.state;
    return error === null ? this.props.children : <Trouble error={error} />;
  }
}
