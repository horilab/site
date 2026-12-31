//! 바뀐 것을 열려 있는 화면에 알린다. 화면마다 듣는 이 하나이고, 말한 차례대로 듣는다.

use tokio::sync::{broadcast, watch};

use crate::types::Event;

/// 듣는 이가 이만큼 밀리면 놓친 것으로 치고, 전체 상태부터 다시 준다
const BEHIND: usize = 64;

pub struct Live {
    say: broadcast::Sender<Event>,
    closed: watch::Sender<bool>,
}

/// 듣는 이 하나
pub struct Listener {
    heard: broadcast::Receiver<Event>,
    closed: watch::Receiver<bool>,
}

/// 들은 것
pub enum Heard {
    /// 바뀐 것 하나 (`Event`가 다른 것보다 커서 상자에 담는다)
    Event(Box<Event>),
    /// 밀려서 놓쳤다
    Missed,
    /// 서버가 닫힌다
    Closed,
}

impl Default for Live {
    fn default() -> Self {
        Self {
            say: broadcast::Sender::new(BEHIND),
            closed: watch::Sender::new(false),
        }
    }
}

impl Live {
    pub fn listen(&self) -> Listener {
        Listener {
            heard: self.say.subscribe(),
            closed: self.closed.subscribe(),
        }
    }

    pub fn tell(&self, event: Event) {
        // 듣는 이가 없으면 아무 일도 아니다
        let _ = self.say.send(event);
    }

    /// 듣는 이를 모두 보낸다. 서버를 끌 때 열려 있는 알림이 붙들지 않게 한다
    pub fn close(&self) {
        self.closed.send_replace(true);
    }
}

impl Listener {
    pub async fn next(&mut self) -> Heard {
        tokio::select! {
            _ = self.closed.wait_for(|closed| *closed) => Heard::Closed,
            heard = self.heard.recv() => match heard {
                Ok(event) => Heard::Event(Box::new(event)),
                Err(broadcast::error::RecvError::Lagged(_)) => Heard::Missed,
                Err(broadcast::error::RecvError::Closed) => Heard::Closed,
            },
        }
    }
}
