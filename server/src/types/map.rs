//! 전체 지도 (`map/<지문>/`): 구조, 코드, 흐름. 도구(`tools/src/map`)가 레포와 실제 메시지 기록에서 뽑아 이 꼴로 쓰고,
//! 화면이 읽는다.
//!
//! 자리도 도구가 정해 여기에 적는다: 화면은 놓지 않고 그리기만 한다. 자리의 단위는 지도의 눈금이고(글자 한 줄이 15쯤),
//! 상자는 `[왼쪽, 위, 너비, 높이]`다.

use schemars::JsonSchema;
use serde::{Deserialize, Serialize};

/// `map.json`과 `code.json`의 꼴 번호
pub const MAP_FORMAT: u32 = 1;

/// 상자: 왼쪽, 위, 너비, 높이
#[derive(Debug, Clone, Copy, Default, PartialEq, Serialize, Deserialize, JsonSchema)]
#[serde(transparent)]
pub struct Box4(pub [f64; 4]);

/// 점: 가로, 세로. 크기면 너비, 높이다
#[derive(Debug, Clone, Copy, Default, PartialEq, Serialize, Deserialize, JsonSchema)]
#[serde(transparent)]
pub struct Point(pub [f64; 2]);

/// 전체 지도 하나 (`map.json`)
#[derive(Debug, Clone, PartialEq, Serialize, Deserialize, JsonSchema)]
#[serde(deny_unknown_fields)]
pub struct Map {
    /// 꼴 번호 (MAP_FORMAT)
    pub format: u32,
    /// 그릴 때 본 것(커밋, 기록) 가운데 가장 나중의 때 (RFC 3339)
    pub made_at: String,
    /// 그릴 때 본 레포
    pub repos: Vec<Repo>,
    pub system: System,
    pub code: Code,
    /// 흐름, 보이는 차례대로
    pub flows: Vec<Flow>,
    /// 사람이 적은 구조와 코드가 어긋난 곳. 빼고 그렸다
    #[serde(default, skip_serializing_if = "Vec::is_empty")]
    pub odd: Vec<String>,
}

/// 레포 하나
#[derive(Debug, Clone, PartialEq, Serialize, Deserialize, JsonSchema)]
#[serde(deny_unknown_fields)]
pub struct Repo {
    /// 이름 (예: `horibot`)
    pub id: String,
    /// 화면에 보이는 이름
    pub title: String,
    /// 그릴 때 본 커밋
    pub commit: String,
    /// 그 커밋의 코드를 볼 수 있는 주소. 뒤에 레포에서 본 파일의 자리를 붙인다
    pub page: String,
    /// 그 커밋의 때 (RFC 3339)
    pub at: String,
}

/// 구조: 어디서 무엇이 돌고 무엇과 이어지나
#[derive(Debug, Clone, PartialEq, Serialize, Deserialize, JsonSchema)]
#[serde(deny_unknown_fields)]
pub struct System {
    /// 지도의 크기
    pub size: Point,
    pub places: Vec<Place>,
    pub programs: Vec<Program>,
    pub links: Vec<Link>,
}

/// 기기 하나나 구역 하나
#[derive(Debug, Clone, PartialEq, Serialize, Deserialize, JsonSchema)]
#[serde(deny_unknown_fields)]
pub struct Place {
    pub id: String,
    pub title: String,
    /// 무엇인지 한 줄
    pub note: String,
    #[serde(rename = "box")]
    pub at: Box4,
}

/// 도는 것 하나 (프로그램, 화면, 저장소, 물건)
#[derive(Debug, Clone, PartialEq, Serialize, Deserialize, JsonSchema)]
#[serde(deny_unknown_fields)]
pub struct Program {
    pub id: String,
    /// 있는 자리 (Place의 id)
    pub place: String,
    pub title: String,
    /// 하는 일 한 줄
    pub note: String,
    /// 누르면 나오는 설명, 문단마다
    #[serde(default, skip_serializing_if = "Vec::is_empty")]
    pub about: Vec<String>,
    pub kind: ProgramKind,
    #[serde(rename = "box")]
    pub at: Box4,
    /// 이것을 이루는 꾸러미 (Package의 id)
    #[serde(default, skip_serializing_if = "Vec::is_empty")]
    pub packages: Vec<String>,
}

/// 도는 것의 갈래
#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize, JsonSchema)]
#[serde(rename_all = "snake_case")]
pub enum ProgramKind {
    /// 도는 프로그램
    Program,
    /// 사람이 보는 화면
    Screen,
    /// 모두가 붙는 길 (메시지 버스)
    Bus,
    /// 저장하는 곳
    Store,
    /// 만질 수 있는 것 (서보, 카메라)
    Thing,
}

/// 둘 사이에 오가는 것
#[derive(Debug, Clone, PartialEq, Serialize, Deserialize, JsonSchema)]
#[serde(deny_unknown_fields)]
pub struct Link {
    /// 거는 쪽 (Program의 id)
    pub from: String,
    pub to: String,
    pub kind: LinkKind,
    /// 무엇이 오가나 한 줄
    pub note: String,
    /// 선이 지나는 점들, 거는 쪽부터
    pub path: Vec<Point>,
}

/// 잇는 길의 갈래
#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize, JsonSchema)]
#[serde(rename_all = "snake_case")]
pub enum LinkKind {
    /// 버스의 메시지
    Bus,
    /// 묻고 답하기 (웹소켓, HTTP)
    Api,
    /// 영상
    Video,
    /// 파일
    Files,
    /// 전기 선 (USB, 서보 버스)
    Wire,
}

/// 코드: 꾸러미와 그 사이의 의존. 속의 타입은 `code.json`에 있다
#[derive(Debug, Clone, PartialEq, Serialize, Deserialize, JsonSchema)]
#[serde(deny_unknown_fields)]
pub struct Code {
    /// 지도의 크기
    pub size: Point,
    /// 레포마다의 자리 (Repo의 id)
    pub areas: Vec<Area>,
    pub packages: Vec<Package>,
    /// 꾸러미 사이의 의존. 다른 의존을 거쳐서도 닿는 것은 뺐다 (모두는 Package의 uses에 있다)
    pub uses: Vec<Need>,
}

/// 레포 하나의 자리
#[derive(Debug, Clone, PartialEq, Serialize, Deserialize, JsonSchema)]
#[serde(deny_unknown_fields)]
pub struct Area {
    pub repo: String,
    #[serde(rename = "box")]
    pub at: Box4,
}

/// 꾸러미 하나 (Rust 크레이트, Python 패키지, TypeScript 꾸러미)
#[derive(Debug, Clone, PartialEq, Serialize, Deserialize, JsonSchema)]
#[serde(deny_unknown_fields)]
pub struct Package {
    /// `<레포>/<폴더를 이은 이름>` (예: `horibot/crates-controller`)
    pub id: String,
    pub repo: String,
    /// 짧은 이름
    pub title: String,
    /// 하는 일 한 줄
    pub note: String,
    pub language: Language,
    /// 레포에서 본 폴더
    pub folder: String,
    #[serde(rename = "box")]
    pub at: Box4,
    /// 상자 안에서 속 그림이 그려지는 자리
    pub view: Box4,
    /// 속 그림의 눈금 하나가 지도에서 얼마인가
    pub scale: f64,
    /// 의존하는 우리 꾸러미
    #[serde(default, skip_serializing_if = "Vec::is_empty")]
    pub uses: Vec<String>,
    /// 든 타입의 이름 (찾기에 쓴다)
    #[serde(default, skip_serializing_if = "Vec::is_empty")]
    pub types: Vec<String>,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize, JsonSchema)]
#[serde(rename_all = "snake_case")]
pub enum Language {
    Rust,
    Python,
    Typescript,
}

/// 꾸러미 하나가 다른 꾸러미를 쓴다
#[derive(Debug, Clone, PartialEq, Serialize, Deserialize, JsonSchema)]
#[serde(deny_unknown_fields)]
pub struct Need {
    pub from: String,
    pub to: String,
    pub path: Vec<Point>,
}

/// 꾸러미마다의 속 (`code.json`)
#[derive(Debug, Clone, PartialEq, Serialize, Deserialize, JsonSchema)]
#[serde(deny_unknown_fields)]
pub struct CodeInside {
    /// 꼴 번호 (MAP_FORMAT)
    pub format: u32,
    /// 상자에 보이는 줄의 끝. 넘으면 몇이 더 있는지만 적는다. 상자의 크기가 이 값으로 정해졌다
    pub most: Most,
    pub packages: Vec<PackageInside>,
}

/// 상자 하나에 보이는 줄의 끝
#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize, JsonSchema)]
#[serde(deny_unknown_fields)]
pub struct Most {
    pub fields: u32,
    pub methods: u32,
    /// 파일에 보이는 함수
    pub calls: u32,
}

/// 꾸러미 하나의 속: 파일마다의 클래스 다이어그램
#[derive(Debug, Clone, PartialEq, Serialize, Deserialize, JsonSchema)]
#[serde(deny_unknown_fields)]
pub struct PackageInside {
    /// Package의 id
    pub id: String,
    pub files: Vec<CodeFile>,
    pub types: Vec<CodeType>,
    /// 한 파일 안의 관계. 파일을 넘는 것은 CodeType의 links에만 있다
    pub lines: Vec<CodeLine>,
}

/// 코드 파일 하나
#[derive(Debug, Clone, PartialEq, Serialize, Deserialize, JsonSchema)]
#[serde(deny_unknown_fields)]
pub struct CodeFile {
    /// 레포에서 본 자리
    pub path: String,
    /// 무엇을 하는 파일인지 한 줄
    pub note: String,
    #[serde(rename = "box")]
    pub at: Box4,
    /// 밖에서 부르는 함수
    #[serde(default, skip_serializing_if = "Vec::is_empty")]
    pub calls: Vec<Member>,
}

/// 타입 하나
#[derive(Debug, Clone, PartialEq, Serialize, Deserialize, JsonSchema)]
#[serde(deny_unknown_fields)]
pub struct CodeType {
    /// 꾸러미 안에서 하나뿐인 이름
    pub id: String,
    pub name: String,
    pub kind: TypeKind,
    /// 무엇인지 한 줄
    pub note: String,
    /// 든 파일 (files의 차례)
    pub file: u32,
    pub line: u32,
    #[serde(rename = "box")]
    pub at: Box4,
    /// 속에 갖는 것
    #[serde(default, skip_serializing_if = "Vec::is_empty")]
    pub fields: Vec<Member>,
    /// 하는 일
    #[serde(default, skip_serializing_if = "Vec::is_empty")]
    pub methods: Vec<Member>,
    /// 다른 타입과의 관계
    #[serde(default, skip_serializing_if = "Vec::is_empty")]
    pub links: Vec<TypeLink>,
}

/// 타입의 갈래
#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize, JsonSchema)]
#[serde(rename_all = "snake_case")]
pub enum TypeKind {
    Struct,
    Enum,
    Trait,
    Class,
    Interface,
    Type,
    /// 화면 조각 (React)
    Screen,
}

/// 필드나 메서드 하나
#[derive(Debug, Clone, PartialEq, Serialize, Deserialize, JsonSchema)]
#[serde(deny_unknown_fields)]
pub struct Member {
    pub name: String,
    /// 코드에 적힌 타입. 메서드면 받는 것과 내는 것이다
    #[serde(rename = "type")]
    pub shape: String,
}

/// 타입 하나에서 다른 타입으로
#[derive(Debug, Clone, PartialEq, Serialize, Deserialize, JsonSchema)]
#[serde(deny_unknown_fields)]
pub struct TypeLink {
    /// 가리키는 타입의 꾸러미 (Package의 id)
    pub package: String,
    /// 그 안의 타입 (CodeType의 id)
    pub to: String,
    pub how: How,
}

/// 관계의 갈래
#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize, JsonSchema)]
#[serde(rename_all = "snake_case")]
pub enum How {
    /// 속에 갖는다
    Has,
    /// 그것의 하나다 (트레이트를 구현하거나 부모를 물려받는다)
    Is,
    /// 하는 일에서 쓴다
    Uses,
}

/// 속 그림의 선 하나
#[derive(Debug, Clone, PartialEq, Serialize, Deserialize, JsonSchema)]
#[serde(deny_unknown_fields)]
pub struct CodeLine {
    pub from: String,
    pub to: String,
    pub how: How,
    pub path: Vec<Point>,
}

/// 흐름 하나: 실제로 오간 메시지를 시간 차례로
#[derive(Debug, Clone, PartialEq, Serialize, Deserialize, JsonSchema)]
#[serde(deny_unknown_fields)]
pub struct Flow {
    pub id: String,
    pub title: String,
    /// 무엇을 하는 흐름인지 한 줄
    pub note: String,
    /// 메시지가 오간 때 (RFC 3339)
    pub at: String,
    /// 어느 기록에서 뽑았나
    pub record: String,
    /// 처음부터 끝까지 [초]
    pub seconds: f64,
    /// 말을 주고받는 것들 (Program의 id), 왼쪽부터
    pub lanes: Vec<String>,
    /// 오간 것, 위부터
    pub rows: Vec<Row>,
    /// 되풀이된 묶음. 줄은 한 번만 적는다
    #[serde(default, skip_serializing_if = "Vec::is_empty")]
    pub loops: Vec<Loop>,
}

/// 이어서 되풀이된 줄들
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize, JsonSchema)]
#[serde(deny_unknown_fields)]
pub struct Loop {
    /// 첫 줄과 마지막 줄 (rows의 차례)
    pub first: u32,
    pub last: u32,
    /// 몇 번
    pub times: u32,
}

/// 흐름의 한 줄
#[derive(Debug, Clone, PartialEq, Serialize, Deserialize, JsonSchema)]
#[serde(deny_unknown_fields)]
pub struct Row {
    /// 시작에서 [초]
    pub at: f64,
    /// 보낸 쪽 (lanes의 차례)
    pub from: u32,
    /// 받은 쪽. from과 같으면 혼자 한 일이다
    pub to: u32,
    pub kind: RowKind,
    /// 메시지의 이름 (코드에 적힌 그대로)
    pub name: String,
    /// 무엇인지 한 줄
    #[serde(default, skip_serializing_if = "String::is_empty")]
    pub note: String,
    /// 답이나 끝이 오기까지 [초]. 되풀이된 줄이면 가운데 값이다. 모르면 없다
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub took: Option<f64>,
}

/// 흐름의 줄의 갈래
#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize, JsonSchema)]
#[serde(rename_all = "snake_case")]
pub enum RowKind {
    /// 묻거나 시킨다
    Ask,
    /// 답한다
    Reply,
    /// 알린다 (답을 기다리지 않는다)
    Tell,
    /// 혼자 한다
    Own,
}
