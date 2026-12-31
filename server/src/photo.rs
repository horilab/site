//! 사진 받기. 그림이 아닌 것(찍은 자리와 때, 기기, 딸린 작은 그림)을 모두 떼고 도는 방향만 남긴다.
//!
//! 뗄 것을 고르지 않고 남길 것을 고른다: 모르는 칸은 버린다. 폰마다 위치를 적는 칸이 달라도 새지 않는다. 그림은 다시
//! 누르지 않으므로 화질이 그대로다.

/// 받는 사진의 끝 [바이트]. 폰의 원본이 4 ~ 8 MB다. 받은 것과 남길 것을 함께 들므로 이것의 두 배가 메모리에 든다
pub const PHOTO_LIMIT: usize = 16 << 20;

/// 받는 꼴
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum Kind {
    Jpeg,
    Png,
    Webp,
}

impl Kind {
    pub fn name(self) -> &'static str {
        match self {
            Self::Jpeg => "jpeg",
            Self::Png => "png",
            Self::Webp => "webp",
        }
    }
}

/// 그림만 남긴 사진
#[derive(Debug, PartialEq, Eq)]
pub struct Clean {
    pub kind: Kind,
    pub width: u32,
    pub height: u32,
    pub bytes: Vec<u8>,
}

/// 그림만 남긴다. 받지 못하는 것이면 까닭을 준다
pub fn clean(data: &[u8]) -> Result<Clean, &'static str> {
    let cleaned = if data.starts_with(&[0xff, 0xd8, 0xff]) {
        jpeg(data)
    } else if data.starts_with(PNG) {
        png(data)
    } else if data.starts_with(b"RIFF") && data.get(8..12) == Some(b"WEBP") {
        webp(data)
    } else {
        return Err("JPEG, PNG, WebP 사진만 받는다");
    };
    cleaned
        .filter(|photo| photo.width > 0 && photo.height > 0)
        .ok_or("사진이 끝까지 오지 않았거나 깨졌다")
}

fn be16(data: &[u8], at: usize) -> Option<usize> {
    let bytes = data.get(at..at + 2)?.try_into().ok()?;
    Some(usize::from(u16::from_be_bytes(bytes)))
}

fn be32(data: &[u8], at: usize) -> Option<u32> {
    Some(u32::from_be_bytes(data.get(at..at + 4)?.try_into().ok()?))
}

fn le32(data: &[u8], at: usize) -> Option<u32> {
    Some(u32::from_le_bytes(data.get(at..at + 4)?.try_into().ok()?))
}

/// 표와 조각이 이어지고, 조각의 머리(SOS) 뒤에는 길이 없이 그림이 온다. 끝(EOI) 뒤에 딸린 것은 버린다
fn jpeg(data: &[u8]) -> Option<Clean> {
    let mut out = Vec::with_capacity(data.len());
    out.extend([0xff, 0xd8]);
    let (mut size, mut turned) = (None, None);
    let mut at = 2;
    loop {
        if *data.get(at)? != 0xff {
            return None;
        }
        // 표 앞의 0xff는 몇 개든 채움이다
        while *data.get(at + 1)? == 0xff {
            at += 1;
        }
        let marker = data[at + 1];
        if marker == 0xd9 {
            out.extend([0xff, 0xd9]);
            break;
        }
        let end = at + 2 + be16(data, at + 2)?;
        let body = data.get(at + 4..end)?;
        let kept = match marker {
            // 크기 (SOF). 0xc4, 0xc8, 0xcc는 표다
            0xc0..=0xcf if ![0xc4, 0xc8, 0xcc].contains(&marker) => {
                size = Some((be16(body, 3)?, be16(body, 1)?));
                true
            }
            // 표와 되돌림 간격, 그림의 머리
            0xc4 | 0xcc | 0xda..=0xdd => true,
            0xe0 => body.starts_with(b"JFIF\0"),
            0xe1 => {
                if let Some(tiff) = body.strip_prefix(b"Exif\0\0") {
                    turned = turned.or(orientation(tiff));
                }
                false
            }
            0xe2 => body.starts_with(b"ICC_PROFILE\0"),
            0xee => body.starts_with(b"Adobe"),
            _ => false,
        };
        if kept {
            out.extend(&data[at..end]);
        }
        at = end;
        if marker == 0xda {
            // 그림 안의 0xff는 0x00이 붙거나 되돌림(0xd0 ~ 0xd7)이다. 다른 것이 나오면 그림이 끝났다
            let start = at;
            while !matches!((data.get(at)?, data.get(at + 1)?), (0xff, next) if !matches!(next, 0 | 0xd0..=0xd7 | 0xff))
            {
                at += 1;
            }
            out.extend(&data[start..at]);
        }
    }
    if let Some(turned) = turned {
        let mut exif = b"Exif\0\0".to_vec();
        exif.extend(only_orientation(turned));
        let length = u16::try_from(exif.len() + 2).ok()?.to_be_bytes();
        out.splice(2..2, [0xff, 0xe1].into_iter().chain(length).chain(exif));
    }
    let (width, height) = size?;
    finished(Kind::Jpeg, width, height, out)
}

const PNG: &[u8] = b"\x89PNG\r\n\x1a\n";

fn png(data: &[u8]) -> Option<Clean> {
    let mut out = Vec::with_capacity(data.len());
    out.extend(PNG);
    let mut size = None;
    let mut at = PNG.len();
    loop {
        let length = usize::try_from(be32(data, at)?).ok()?;
        let name = data.get(at + 4..at + 8)?;
        let body = data.get(at + 8..at.checked_add(12)?.checked_add(length)? - 4)?;
        let end = at + 12 + length;
        data.get(..end)?;
        match name {
            b"IHDR" => size = Some((be32(body, 0)?, be32(body, 4)?)),
            b"eXIf" => {
                if let Some(turned) = orientation(body) {
                    let mut chunk = b"eXIf".to_vec();
                    chunk.extend(only_orientation(turned));
                    out.extend(u32::try_from(chunk.len() - 4).ok()?.to_be_bytes());
                    out.extend(&chunk);
                    out.extend(crc(&chunk).to_be_bytes());
                }
            }
            _ => {}
        }
        if [
            b"IHDR", b"PLTE", b"IDAT", b"IEND", b"tRNS", b"gAMA", b"cHRM", b"sRGB", b"iCCP",
            b"sBIT", b"cICP",
        ]
        .iter()
        .any(|kept| name == *kept)
        {
            out.extend(&data[at..end]);
        }
        if name == b"IEND" {
            break;
        }
        at = end;
    }
    let (width, height) = size?;
    finished(
        Kind::Png,
        usize::try_from(width).ok()?,
        usize::try_from(height).ok()?,
        out,
    )
}

/// PNG의 조각마다 붙는 확인 값
fn crc(data: &[u8]) -> u32 {
    !data.iter().fold(!0, |sum, byte| {
        (0..8).fold(sum ^ u32::from(*byte), |sum, _| {
            (sum >> 1) ^ (0xedb8_8320 & (sum & 1).wrapping_neg())
        })
    })
}

fn webp(data: &[u8]) -> Option<Clean> {
    let mut out = Vec::with_capacity(data.len());
    out.extend(b"RIFF\0\0\0\0WEBP");
    let (mut size, mut turned) = (None, None);
    let whole = 8 + usize::try_from(le32(data, 4)?).ok()?;
    let data = data.get(..whole)?;
    let mut at = 12;
    while at < data.len() {
        let name = data.get(at..at + 4)?;
        let length = usize::try_from(le32(data, at + 4)?).ok()?;
        let body = data.get(at + 8..(at + 8).checked_add(length)?)?;
        // 조각은 짝수 자리에서 끝난다
        let end = (at + 8 + length).next_multiple_of(2).min(data.len());
        let three =
            |from: usize| Some(le32(&[body.get(from..from + 3)?, &[0]].concat(), 0)? as usize + 1);
        match name {
            b"VP8X" => size = Some((three(4)?, three(7)?)),
            b"VP8 " if size.is_none() => {
                let sides = le32(body, 6)? as usize;
                size = Some((sides & 0x3fff, (sides >> 16) & 0x3fff));
            }
            b"VP8L" if size.is_none() => {
                let sides = le32(body, 1)? as usize;
                size = Some(((sides & 0x3fff) + 1, ((sides >> 14) & 0x3fff) + 1));
            }
            b"EXIF" => turned = orientation(body.strip_prefix(b"Exif\0\0").unwrap_or(body)),
            _ => {}
        }
        if [
            b"VP8X", b"VP8 ", b"VP8L", b"ALPH", b"ANIM", b"ANMF", b"ICCP",
        ]
        .iter()
        .any(|kept| name == *kept)
        {
            let start = out.len();
            out.extend(&data[at..end]);
            if name == b"VP8X" {
                // 뗀 것(EXIF 0x08, XMP 0x04)이 있다는 표시도 지운다
                out[start + 8] &= !0x0c;
            }
        }
        at = end;
    }
    if let (Some(turned), Some(b"VP8X")) = (turned, out.get(12..16)) {
        out[20] |= 0x08;
        let exif = only_orientation(turned);
        out.extend(b"EXIF");
        out.extend(u32::try_from(exif.len()).ok()?.to_le_bytes());
        out.extend(exif);
    }
    let length = u32::try_from(out.len() - 8).ok()?.to_le_bytes();
    out[4..8].copy_from_slice(&length);
    let (width, height) = size?;
    finished(Kind::Webp, width, height, out)
}

fn finished(kind: Kind, width: usize, height: usize, bytes: Vec<u8>) -> Option<Clean> {
    Some(Clean {
        kind,
        width: u32::try_from(width).ok()?,
        height: u32::try_from(height).ok()?,
        bytes,
    })
}

/// 도는 방향이 적힌 칸의 번호
const ORIENTATION: usize = 0x0112;

/// EXIF에 적힌 도는 방향 (2 ~ 8). 바로 선 것(1)과 적히지 않은 것은 없다고 본다
fn orientation(tiff: &[u8]) -> Option<u8> {
    let little = match tiff.get(..4)? {
        b"II*\0" => true,
        b"MM\0*" => false,
        _ => return None,
    };
    let two = |at: usize| {
        let bytes: [u8; 2] = tiff.get(at..at.checked_add(2)?)?.try_into().ok()?;
        Some(usize::from(if little {
            u16::from_le_bytes(bytes)
        } else {
            u16::from_be_bytes(bytes)
        }))
    };
    let first = if little {
        le32(tiff, 4)?
    } else {
        be32(tiff, 4)?
    } as usize;
    (0..two(first)?)
        .map(|i| first + 2 + 12 * i)
        .find(|at| two(*at) == Some(ORIENTATION))
        .and_then(|at| two(at + 8))
        .and_then(|turned| u8::try_from(turned).ok())
        .filter(|turned| (2..=8).contains(turned))
}

/// 도는 방향 하나만 든 EXIF
fn only_orientation(turned: u8) -> Vec<u8> {
    let mut tiff = b"MM\0*\0\0\0\x08\0\x01\x01\x12\0\x03\0\0\0\x01\0".to_vec();
    tiff.extend([turned, 0, 0, 0, 0, 0, 0]);
    tiff
}
