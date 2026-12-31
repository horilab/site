-- 표 다섯 (docs/decisions/0001-site-build.md의 2). here만 덮어쓰고 나머지는 쌓기만 한다.
--
-- at은 화면에서 누른 때, came은 서버에 온 때다. 서버가 멈춘 동안 누른 것은 나중에 온다. 지금 상태는 at으로 가린다.

CREATE TABLE done_log (
  id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  -- 화면이 붙인 번호. 두 번 와도 한 번만 적힌다
  key text NOT NULL UNIQUE,
  guide text NOT NULL,
  what text NOT NULL CHECK (what IN ('done', 'undone', 'restart')),
  -- 처음부터(restart)는 단계가 없다
  step text CHECK ((step IS NULL) = (what = 'restart')),
  -- 완료할 때의 단계 지문
  print text CHECK ((print IS NOT NULL) = (what = 'done')),
  at timestamptz NOT NULL,
  came timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX done_log_last ON done_log (guide, step, at DESC, id DESC);

CREATE TABLE note_log (
  id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  key text NOT NULL UNIQUE,
  guide text NOT NULL,
  step text NOT NULL,
  -- 빈 글은 지운 것이다
  body text NOT NULL,
  at timestamptz NOT NULL,
  came timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX note_log_last ON note_log (guide, step, at DESC, id DESC);

CREATE TABLE photo (
  id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  -- 내용의 지문이자 파일 이름. 같은 사진은 한 번만 적힌다
  sha text NOT NULL UNIQUE,
  kind text NOT NULL CHECK (kind IN ('jpeg', 'png', 'webp')),
  width integer NOT NULL,
  height integer NOT NULL,
  bytes integer NOT NULL,
  at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE ask_log (
  id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  guide text NOT NULL,
  step text NOT NULL,
  question text NOT NULL,
  answer text NOT NULL,
  verdict text NOT NULL CHECK (verdict IN ('right', 'fix', 'look_more')),
  -- 같이 보낸 사진의 번호
  photos bigint[] NOT NULL DEFAULT '{}',
  at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX ask_log_guide ON ask_log (guide, id);

CREATE TABLE here (
  guide text PRIMARY KEY,
  step text NOT NULL,
  -- 이 단계를 보기 시작한 때
  at timestamptz NOT NULL
);
