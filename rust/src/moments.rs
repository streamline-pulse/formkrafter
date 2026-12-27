//! Dates, times and their limits — `utils/moments.ts` in the core.
//!
//! Forms hold ISO texts without an offset, on the organisation's clock. Everything is computed on
//! the calendar itself, so the browser, the phone and the server find the same day.

use std::time::{SystemTime, UNIX_EPOCH};

use serde_json::{Map, Value};

use crate::js::Js;

#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub enum MomentKind {
    Date,
    DateTime,
    Time,
}

/// Seconds on the local calendar since 1970-01-01T00:00; since midnight for a time.
#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub struct Moment {
    pub kind: MomentKind,
    pub at: i64,
}

const DAY: i64 = 86_400;
const UNITS: [&str; 5] = ["years", "months", "days", "hours", "minutes"];
const MAX_GAP: f64 = 1_000_000.0;

impl Moment {
    /// Reads `2026-12-31`, `2026-12-31T17:00[:00]` or `17:00[:00]`; `None` for a day or an hour
    /// that does not exist.
    pub fn parse(text: &str) -> Option<Moment> {
        if !text.is_ascii() {
            return None;
        }
        if let Some((date, time)) = text.split_once('T') {
            return Some(Moment {
                kind: MomentKind::DateTime,
                at: parse_day(date)? * DAY + parse_clock(time)?,
            });
        }
        if let Some(day) = parse_day(text) {
            return Some(Moment {
                kind: MomentKind::Date,
                at: day * DAY,
            });
        }
        parse_clock(text).map(|at| Moment {
            kind: MomentKind::Time,
            at,
        })
    }

    /// Now in UTC, to the minute.
    pub fn utc_now() -> Moment {
        let seconds = SystemTime::now()
            .duration_since(UNIX_EPOCH)
            .map(|elapsed| elapsed.as_secs() as i64)
            .unwrap_or(0);
        Moment {
            kind: MomentKind::DateTime,
            at: seconds - seconds % 60,
        }
    }

    /// Days since 1970-01-01.
    pub fn day(&self) -> i64 {
        self.at.div_euclid(DAY)
    }

    /// The moment as forms hold it, to the minute.
    pub fn to_iso(&self) -> String {
        self.written("YYYY-MM-DD", "T")
    }

    /// The moment as people read it, the date in the order of `pattern` (`DD/MM/YYYY`).
    pub fn format(&self, pattern: &str) -> String {
        self.written(pattern, " ")
    }

    fn written(&self, pattern: &str, separator: &str) -> String {
        if self.kind == MomentKind::Time {
            return clock_text(self.at.max(0));
        }
        let (year, month, day) = civil_from_days(self.day());
        let date = pattern
            .replacen("YYYY", &format!("{year:04}"), 1)
            .replacen("MM", &format!("{month:02}"), 1)
            .replacen("DD", &format!("{day:02}"), 1);
        match self.kind {
            MomentKind::Date => date,
            _ => format!("{date}{separator}{}", clock_text(self.at.rem_euclid(DAY))),
        }
    }
}

fn clock_text(seconds: i64) -> String {
    format!("{:02}:{:02}", seconds / 3600, seconds / 60 % 60)
}

fn digits(text: &str, width: usize) -> Option<i64> {
    if text.len() != width || !text.bytes().all(|b| b.is_ascii_digit()) {
        return None;
    }
    text.parse().ok()
}

fn parse_day(text: &str) -> Option<i64> {
    let mut parts = text.split('-');
    let year = digits(parts.next()?, 4)?;
    let month = digits(parts.next()?, 2)?;
    let day = digits(parts.next()?, 2)?;
    let exists = parts.next().is_none()
        && year >= 1
        && (1..=12).contains(&month)
        && (1..=days_in_month(year, month)).contains(&day);
    exists.then(|| days_from_civil(year, month, day))
}

fn parse_clock(text: &str) -> Option<i64> {
    let mut parts = text.split(':');
    let hour = digits(parts.next()?, 2)?;
    let minute = digits(parts.next()?, 2)?;
    let second = match parts.next() {
        None => 0,
        Some(text) => {
            let (second, fraction) = match text.split_once('.') {
                Some((second, fraction)) => (second, Some(fraction)),
                None => (text, None),
            };
            if fraction.is_some_and(|f| f.len() > 9 || digits(f, f.len().max(1)).is_none()) {
                return None;
            }
            digits(second, 2)?
        }
    };
    let exists = parts.next().is_none() && hour <= 23 && minute <= 59 && second <= 59;
    exists.then_some(hour * 3600 + minute * 60 + second)
}

/// Days since 1970-01-01 of a proleptic Gregorian date.
pub fn days_from_civil(year: i64, month: i64, day: i64) -> i64 {
    let y = if month <= 2 { year - 1 } else { year };
    let era = y.div_euclid(400);
    let yoe = y - era * 400;
    let doy = (153 * (month + if month > 2 { -3 } else { 9 }) + 2) / 5 + day - 1;
    let doe = yoe * 365 + yoe / 4 - yoe / 100 + doy;
    era * 146_097 + doe - 719_468
}

pub fn civil_from_days(days: i64) -> (i64, i64, i64) {
    let z = days + 719_468;
    let era = z.div_euclid(146_097);
    let doe = z - era * 146_097;
    let yoe = (doe - doe / 1460 + doe / 36_524 - doe / 146_096) / 365;
    let doy = doe - (365 * yoe + yoe / 4 - yoe / 100);
    let mp = (5 * doy + 2) / 153;
    let month = mp + if mp < 10 { 3 } else { -9 };
    (
        yoe + era * 400 + i64::from(month <= 2),
        month,
        doy - (153 * mp + 2) / 5 + 1,
    )
}

pub fn days_in_month(year: i64, month: i64) -> i64 {
    match month {
        2 if year % 4 == 0 && (year % 100 != 0 || year % 400 == 0) => 29,
        2 => 28,
        4 | 6 | 9 | 11 => 30,
        _ => 31,
    }
}

/// 1 = Monday … 7 = Sunday.
pub fn iso_weekday(days: i64) -> i64 {
    (days + 3).rem_euclid(7) + 1
}

/// An answer by its key, or inside one: `stay.to`.
pub fn answer_at<'a>(scope: &'a Js, path: &str) -> &'a Js {
    let direct = scope.get(path);
    if *direct != Js::Undefined {
        return direct;
    }
    path.split('.')
        .fold(scope, |current, part| current.get(part))
}

pub(crate) fn parse_js(value: &Js) -> Option<Moment> {
    match value {
        Js::Str(text) => Moment::parse(text),
        _ => None,
    }
}

fn whole(value: &Value) -> Option<i64> {
    let n = value.as_f64()?;
    (n.fract() == 0.0 && n.abs() <= MAX_GAP).then_some(n as i64)
}

/// What is wrong with a limit, whatever the answers; `None` when it can be used.
pub fn limit_problem(limit: &Value) -> Option<String> {
    let bound = match limit {
        Value::String(text) => {
            return Moment::parse(text)
                .is_none()
                .then(|| "must be a date or a time that exists".to_string())
        }
        Value::Object(bound) if bound.contains_key("base") => bound,
        _ => return Some("must be a date, a time or a limit with a base".to_string()),
    };
    match bound.get("base").and_then(Value::as_str) {
        Some("today" | "now") => {}
        Some("field") => {
            if !bound
                .get("field")
                .and_then(Value::as_str)
                .is_some_and(|f| !f.is_empty())
            {
                return Some("field must be the key of a field".to_string());
            }
        }
        _ => return Some("base must be today, now or field".to_string()),
    }
    UNITS
        .iter()
        .find(|unit| {
            bound
                .get(**unit)
                .is_some_and(|gap| !gap.is_null() && whole(gap).is_none())
        })
        .map(|unit| format!("{unit} must be a whole number"))
}

/// The day number `months` later; the 31st plus one month is the last day of a shorter month.
pub fn add_months(day: i64, months: i64) -> i64 {
    let (year, month, day_of_month) = civil_from_days(day);
    let index = year * 12 + month - 1 + months;
    let (year, month) = (index.div_euclid(12), index.rem_euclid(12) + 1);
    days_from_civil(year, month, day_of_month.min(days_in_month(year, month)))
}

fn shifted(moment: Moment, bound: &Map<String, Value>) -> Moment {
    let gap = |unit: &str| bound.get(unit).and_then(whole).unwrap_or(0);
    let clock = gap("hours") * 3600 + gap("minutes") * 60;
    if moment.kind == MomentKind::Time {
        return Moment {
            kind: MomentKind::Time,
            at: moment.at + clock,
        };
    }

    let day = add_months(moment.day(), gap("years") * 12 + gap("months"));
    Moment {
        kind: if clock != 0 {
            MomentKind::DateTime
        } else {
            moment.kind
        },
        at: (day + gap("days")) * DAY + moment.at.rem_euclid(DAY) + clock,
    }
}

/// The moment a limit stands for on these answers; `None` while the field it follows is empty or
/// unreadable.
pub fn resolve_moment(limit: &Value, scope: &Js, now: Moment) -> Option<Moment> {
    let bound = match limit {
        Value::String(text) => return Moment::parse(text),
        Value::Object(bound) => bound,
        _ => return None,
    };
    let base = match bound.get("base").and_then(Value::as_str) {
        Some("field") => {
            let field = bound.get("field").and_then(Value::as_str).unwrap_or("");
            parse_js(answer_at(scope, field))?
        }
        Some("today") => Moment {
            kind: MomentKind::Date,
            at: now.day() * DAY,
        },
        _ => now,
    };
    let moment = shifted(base, bound);
    // Past the years a date can be written in, the limit says nothing.
    let writable = days_from_civil(1, 1, 1)..=days_from_civil(9999, 12, 31);
    (moment.kind == MomentKind::Time || writable.contains(&moment.day())).then_some(moment)
}

/// The limit read as the value is; `None` when they cannot be compared (a date with an hour).
pub fn align_limit(value: MomentKind, limit: Moment) -> Option<Moment> {
    match (value, limit.kind) {
        (MomentKind::Date, MomentKind::Time) | (MomentKind::Time, MomentKind::Date) => None,
        (MomentKind::Date, _) => Some(Moment {
            kind: MomentKind::Date,
            at: limit.day() * DAY,
        }),
        (MomentKind::Time, MomentKind::DateTime) => Some(Moment {
            kind: MomentKind::Time,
            at: limit.at.rem_euclid(DAY),
        }),
        _ => Some(limit),
    }
}

/// True when the value is not before (`earliest`) or not after the limit; a limit that cannot be
/// compared refuses nothing.
pub fn within_limit(value: Moment, limit: Moment, earliest: bool) -> bool {
    let Some(bound) = align_limit(value.kind, limit) else {
        return true;
    };
    let with_hour = value.kind == MomentKind::DateTime;
    let at = if with_hour && bound.kind == MomentKind::Time {
        value.at.rem_euclid(DAY)
    } else {
        value.at
    };
    if earliest {
        return at >= bound.at;
    }
    // A last day includes all its hours.
    let end = if with_hour && bound.kind == MomentKind::Date {
        DAY - 1
    } else {
        0
    };
    at <= bound.at + end
}

fn yearly(entry: &str) -> Option<(i64, i64)> {
    let (month, day) = entry.split_once('-')?;
    let (month, day) = (digits(month, 2)?, digits(day, 2)?);
    ((1..=12).contains(&month) && (1..=days_in_month(2000, month)).contains(&day))
        .then_some((month, day))
}

fn period(entry: &Map<String, Value>) -> Option<(i64, i64)> {
    let end = |name: &str| entry.get(name).and_then(Value::as_str).and_then(parse_day);
    Some((end("from")?, end("to")?))
}

pub fn closed_date_problem(entry: &Value) -> Option<&'static str> {
    match entry {
        Value::String(text) => (parse_day(text).is_none() && yearly(text).is_none())
            .then_some("must be a date, or MM-DD for every year"),
        Value::Object(entry) => match period(entry) {
            None => Some("must have a date in from and to"),
            Some((start, end)) if start > end => Some("must end after it starts"),
            Some(_) => None,
        },
        _ => Some("must be a date or a period"),
    }
}

/// True on a closed day: `2026-12-25`, `12-25` every year, or a period, both ends included.
pub fn is_closed_date(day: i64, entries: &[Value]) -> bool {
    entries.iter().any(|entry| match entry {
        Value::String(text) => match yearly(text) {
            Some(every) => {
                let (_, month, day_of_month) = civil_from_days(day);
                (month, day_of_month) == every
            }
            None => parse_day(text) == Some(day),
        },
        Value::Object(entry) => {
            period(entry).is_some_and(|(start, end)| (start..=end).contains(&day))
        }
        _ => false,
    })
}
