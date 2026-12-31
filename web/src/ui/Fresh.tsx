// 화면 위 가운데: 새 판이 왔으면 바꾸는 단추, 지금 것과 어긋나 있으면 그 말. 좁은 화면에서는 이름과 단추 아래다

const PLACE =
  "absolute top-[clamp(0.875rem,2vw,1.875rem)] left-1/2 z-30 inline-flex h-10 -translate-x-1/2 animate-come items-center rounded-full px-5 text-[0.9375rem] whitespace-nowrap tall:top-16";

interface FreshProps {
  /** 새 판이 왔으면 바꾸는 일과 단추의 이름 */
  change: { label: string; act: () => void } | null;
  /** 어긋나 있으면 그 말. 새로 만드는 중이면 점이 깜빡인다 */
  told: { text: string; making: boolean } | null;
}

export function Fresh({ change, told }: FreshProps) {
  if (change)
    return (
      <button
        type="button"
        onClick={change.act}
        className={`${PLACE} bg-accent font-[650] text-white`}
      >
        {change.label}
      </button>
    );
  return (
    told && (
      <p
        data-making={told.making || undefined}
        className={`${PLACE} bg-card font-[550] before:mr-2 before:size-2 before:rounded-full before:bg-current data-making:before:animate-beat`}
      >
        {told.text}
      </p>
    )
  );
}
