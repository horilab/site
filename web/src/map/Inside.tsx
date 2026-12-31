// 꾸러미 하나의 속: 파일마다의 클래스 다이어그램. 멀면 상자의 자리만 그리고, 다가간 파일만 글까지 그린다

import { memo, useMemo } from "react";

import type { CodeFile, CodeType, Member, Most, PackageInside } from "../contract/code";
import { seat } from "./logic/camera";
import { within } from "./logic/facts";
import { bent, blocks, head } from "./logic/lines";
import { grown, type Level, nameSize, shortName } from "./logic/near";
import { FILE, TYPE } from "./logic/sizes";

interface InsideProps {
  inside: PackageInside;
  /** 꾸러미의 폴더 */
  folder: string;
  /** 상자 안에서 그려지는 자리: 왼쪽, 위(지도의 눈금), 너비, 높이(속의 눈금) */
  at: string;
  scale: number;
  level: Level;
  /** 속의 글자가 제 크기의 몇 배로 보이나. 이름만 보이는 배율에서만 준다 */
  size: number;
  /** 보이는 파일의 차례 */
  files: string;
  most: Most;
  type: string | null;
  kin: Set<string> | null;
}

export const Inside = memo(function Inside(props: InsideProps) {
  const { inside, folder, at, scale, level, size, files, most, type, kin } = props;
  const [left = 0, top = 0, width = 0, height = 0] = at.split(",").map(Number);
  const far = useMemo(
    () => ({
      files: blocks(inside.files.map(({ box }) => box)),
      types: blocks(inside.types.map(({ box }) => box)),
    }),
    [inside],
  );
  const seen = files ? files.split(",").map(Number) : [];
  return (
    <div
      style={{
        ...{ left, top, width, height, transform: `scale(${scale})` },
        ["--size" as string]: `calc(var(--zoom) * ${scale})`,
      }}
      className="pointer-events-none absolute origin-top-left *:pointer-events-auto"
    >
      <svg
        viewBox={`0 0 ${width} ${height}`}
        aria-hidden
        className="pointer-events-none! absolute inset-0 size-full overflow-visible"
      >
        {level !== "far" && <path d={far.files} className="fill-raised" />}
        <path
          d={far.types}
          data-under={level === "files" || undefined}
          className="fill-faint data-under:opacity-45"
        />
      </svg>
      {level === "files" &&
        seen.map((i) => {
          const { path, box } = inside.files[i]!;
          const name = shortName(within(folder, path));
          const letters = nameSize(name, box[2] * size, box[3] * size);
          return (
            <button
              key={path}
              type="button"
              tabIndex={-1}
              data-file={i}
              title={within(folder, path)}
              style={{ ...seat(box), fontSize: `calc(${letters}px / var(--size))` }}
              className="absolute overflow-hidden rounded-[10px] text-center leading-none font-[650] whitespace-nowrap hover:bg-accent/15"
            >
              {letters > 0 && name}
            </button>
          );
        })}
      {level === "types" && (
        <>
          {seen.map((i) => (
            <File key={i} file={inside.files[i]!} at={i} {...{ folder, most }} />
          ))}
          <svg
            viewBox={`0 0 ${width} ${height}`}
            fill="none"
            aria-hidden
            className="pointer-events-none! absolute inset-0 size-full overflow-visible"
          >
            {inside.lines.map(({ from, to, how, path }, i) => {
              const mine = !!type && (from === type || to === type);
              return (
                <g
                  key={i}
                  data-off={(kin && !mine) || undefined}
                  data-mine={mine || undefined}
                  className="fill-mute stroke-mute data-mine:invisible data-off:opacity-25"
                >
                  <path d={bent(path, 6, how === "is" ? 10 : 6)} fill="none" strokeWidth={1.2} />
                  <path
                    d={head(path, how === "is" ? 11 : 8)}
                    strokeWidth={how === "is" ? 1.2 : 0}
                    fill={how === "is" ? "none" : undefined}
                  />
                </g>
              );
            })}
          </svg>
          {inside.types
            .filter(({ file }) => seen.includes(file))
            .map((one) => (
              <Type
                key={one.id}
                {...{ one, most }}
                chosen={one.id === type}
                off={!!kin && !kin.has(one.id)}
                lit={!!kin?.has(one.id)}
              />
            ))}
        </>
      )}
    </div>
  );
});

interface FileProps {
  file: CodeFile;
  at: number;
  folder: string;
  most: Most;
}

const File = memo(function File({ file, at, folder, most }: FileProps) {
  const { path, note, box, calls = [] } = file;
  const name = within(folder, path);
  return (
    <div
      style={{ ...seat(box), paddingInline: FILE.edge }}
      className="absolute rounded-[10px] bg-raised"
    >
      <button
        type="button"
        tabIndex={-1}
        data-file={at}
        style={{ fontSize: grown(name, FILE.name, 11, box[2] - FILE.edge * 2) }}
        className="mt-2.5 block max-w-full truncate leading-[1.25] font-[650] tracking-[-0.02em] hover:text-accent"
      >
        {name}
      </button>
      <p style={{ fontSize: FILE.note }} className="truncate leading-[1.3] text-mute">
        {note}
      </p>
      {calls.length > 0 && (
        <div
          style={{
            ...{ left: FILE.edge, right: FILE.edge, bottom: 9 },
            ...{ fontSize: TYPE.line, lineHeight: `${TYPE.row}px` },
          }}
          className="absolute"
        >
          <Rows members={calls} most={most.calls} call />
        </div>
      )}
    </div>
  );
});

interface TypeProps {
  one: CodeType;
  most: Most;
  chosen: boolean;
  /** 고른 것과 이어진 것 */
  lit: boolean;
  off: boolean;
}

const Type = memo(function Type({ one, most, chosen, lit, off }: TypeProps) {
  const { id, name, kind, note, box, fields = [], methods = [] } = one;
  return (
    <button
      type="button"
      tabIndex={-1}
      data-type={id}
      data-chosen={chosen || undefined}
      data-lit={lit || undefined}
      data-off={off || undefined}
      data-bare={kind === "trait" || kind === "interface" || undefined}
      style={{
        ...{ ...seat(box), paddingInline: TYPE.side },
        ...{ fontSize: TYPE.line, lineHeight: `${TYPE.row}px` },
      }}
      className="group absolute flex flex-col rounded-[7px] border border-rule bg-card text-left transition-opacity duration-250 hover:border-accent data-lit:border-accent data-off:opacity-40 data-chosen:bg-accent data-chosen:text-white data-chosen:[--color-mute:#ffffffb0] data-chosen:[--color-rule:#ffffff50]"
    >
      <b
        style={{
          height: TYPE.top,
          fontSize: grown(name, TYPE.name, 9.5, box[2] - TYPE.side * 2 - 2),
        }}
        className="block shrink-0 truncate leading-[1.75] font-[650] tracking-[-0.02em] group-data-bare:italic"
      >
        {name}
      </b>
      {note && (
        <span style={{ fontSize: TYPE.note }} className="block shrink-0 truncate text-mute">
          {note}
        </span>
      )}
      {fields.length > 0 && <Rows members={fields} most={most.fields} />}
      {methods.length > 0 && <Rows members={methods} most={most.methods} call />}
    </button>
  );
});

/** 한 줄에 하나씩. 넘치면 몇이 더 있는지 */
function Rows({
  members,
  most,
  call = false,
}: {
  members: Member[];
  most: number;
  call?: boolean;
}) {
  return (
    <span
      style={{ marginTop: TYPE.gap / 2, paddingTop: TYPE.gap / 2 - 1 }}
      className="block shrink-0 border-t border-rule"
    >
      {members.slice(0, most).map(({ name, type }, i) => (
        <span key={i} className="block truncate">
          {call ? `${name}()` : name || type}
          {!call && name && type && <span className="text-mute">: {type}</span>}
        </span>
      ))}
      {members.length > most && <span className="block text-mute">+{members.length - most}</span>}
    </span>
  );
}
