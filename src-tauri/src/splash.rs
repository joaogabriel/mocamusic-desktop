use std::sync::Mutex;
use std::time::{Duration, Instant};

pub const SPLASH_WINDOW_LABEL: &str = "splashscreen";
// Keeps the splash from flashing when both tasks finish almost instantly.
pub const SPLASH_MIN_DISPLAY: Duration = Duration::from_millis(900);
// Safety net: the main window shows even if the frontend never reports ready.
pub const SPLASH_MAX_WAIT: Duration = Duration::from_secs(20);

#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum SetupTask {
    Frontend,
    Backend,
}

impl SetupTask {
    pub fn parse(raw: &str) -> Option<SetupTask> {
        match raw {
            "frontend" => Some(SetupTask::Frontend),
            "backend" => Some(SetupTask::Backend),
            _ => None,
        }
    }
}

#[derive(Debug, Default)]
pub struct SetupFlags {
    frontend_done: bool,
    backend_done: bool,
    revealed: bool,
}

impl SetupFlags {
    /// Marks a task as done. Returns true when both tasks are done and the
    /// main window has not been revealed yet.
    pub fn complete(&mut self, task: SetupTask) -> bool {
        match task {
            SetupTask::Frontend => self.frontend_done = true,
            SetupTask::Backend => self.backend_done = true,
        }
        self.frontend_done && self.backend_done && !self.revealed
    }

    /// Claims the right to reveal the main window. Returns true only once.
    pub fn claim_reveal(&mut self) -> bool {
        if self.revealed {
            return false;
        }
        self.revealed = true;
        true
    }

    pub fn is_revealed(&self) -> bool {
        self.revealed
    }
}

pub struct SetupState {
    pub flags: Mutex<SetupFlags>,
    pub started_at: Instant,
}

impl SetupState {
    pub fn new() -> SetupState {
        SetupState {
            flags: Mutex::new(SetupFlags::default()),
            started_at: Instant::now(),
        }
    }
}

pub fn remaining_min_display(elapsed: Duration) -> Duration {
    SPLASH_MIN_DISPLAY.saturating_sub(elapsed)
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn parse_accepts_known_tasks() {
        assert_eq!(SetupTask::parse("frontend"), Some(SetupTask::Frontend));
        assert_eq!(SetupTask::parse("backend"), Some(SetupTask::Backend));
    }

    #[test]
    fn parse_rejects_unknown_task() {
        assert_eq!(SetupTask::parse("other"), None);
        assert_eq!(SetupTask::parse(""), None);
    }

    #[test]
    fn complete_is_not_ready_with_only_frontend() {
        let mut flags = SetupFlags::default();
        assert!(!flags.complete(SetupTask::Frontend));
    }

    #[test]
    fn complete_is_not_ready_with_only_backend() {
        let mut flags = SetupFlags::default();
        assert!(!flags.complete(SetupTask::Backend));
    }

    #[test]
    fn complete_is_ready_when_both_done_in_either_order() {
        let mut flags = SetupFlags::default();
        flags.complete(SetupTask::Backend);
        assert!(flags.complete(SetupTask::Frontend));
        let mut flags = SetupFlags::default();
        flags.complete(SetupTask::Frontend);
        assert!(flags.complete(SetupTask::Backend));
    }

    #[test]
    fn complete_is_idempotent_for_repeated_task() {
        let mut flags = SetupFlags::default();
        assert!(!flags.complete(SetupTask::Frontend));
        assert!(!flags.complete(SetupTask::Frontend));
    }

    #[test]
    fn claim_reveal_succeeds_only_once() {
        let mut flags = SetupFlags::default();
        assert!(flags.claim_reveal());
        assert!(!flags.claim_reveal());
    }

    #[test]
    fn complete_is_not_ready_after_reveal() {
        let mut flags = SetupFlags::default();
        flags.complete(SetupTask::Backend);
        flags.claim_reveal();
        assert!(!flags.complete(SetupTask::Frontend));
    }

    #[test]
    fn timeout_path_can_reveal_without_any_task_done() {
        let mut flags = SetupFlags::default();
        assert!(!flags.is_revealed());
        assert!(flags.claim_reveal());
        assert!(flags.is_revealed());
    }

    #[test]
    fn remaining_min_display_counts_down_and_saturates() {
        assert_eq!(remaining_min_display(Duration::ZERO), SPLASH_MIN_DISPLAY);
        assert_eq!(
            remaining_min_display(Duration::from_millis(300)),
            Duration::from_millis(600)
        );
        assert_eq!(remaining_min_display(Duration::from_secs(5)), Duration::ZERO);
    }

    #[test]
    fn max_wait_is_longer_than_min_display() {
        assert!(SPLASH_MAX_WAIT > SPLASH_MIN_DISPLAY);
    }
}
