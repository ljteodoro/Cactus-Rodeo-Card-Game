CREATE TABLE profiles (
  id TEXT PRIMARY KEY NOT NULL,
  nickname TEXT NOT NULL DEFAULT 'Player',
  balance INTEGER NOT NULL DEFAULT 100,
  wins INTEGER NOT NULL DEFAULT 0,
  losses INTEGER NOT NULL DEFAULT 0,
  ties INTEGER NOT NULL DEFAULT 0,
  streak INTEGER NOT NULL DEFAULT 0,
  best_streak INTEGER NOT NULL DEFAULT 0,
  biggest_pot INTEGER NOT NULL DEFAULT 0,
  highest_balance INTEGER NOT NULL DEFAULT 100,
  total_wagered INTEGER NOT NULL DEFAULT 0,
  active_room TEXT,
  created_at INTEGER NOT NULL,
  updated_at INTEGER NOT NULL
);
--> statement-breakpoint
CREATE TABLE profile_rounds (
  account_id TEXT NOT NULL REFERENCES profiles(id),
  room_code TEXT NOT NULL,
  round_no INTEGER NOT NULL,
  mode TEXT NOT NULL,
  result TEXT NOT NULL CHECK(result IN ('win','loss','tie')),
  score INTEGER NOT NULL,
  balance INTEGER NOT NULL,
  payout INTEGER NOT NULL DEFAULT 0,
  wager INTEGER NOT NULL DEFAULT 0,
  net INTEGER NOT NULL DEFAULT 0,
  completed_at INTEGER NOT NULL,
  PRIMARY KEY(account_id,room_code,round_no)
);
--> statement-breakpoint
CREATE INDEX profile_rounds_recent ON profile_rounds(account_id,completed_at DESC);
--> statement-breakpoint
CREATE TRIGGER apply_profile_round AFTER INSERT ON profile_rounds
BEGIN
 UPDATE profiles SET
  balance=NEW.balance,
  wins=wins+CASE WHEN NEW.result='win' THEN 1 ELSE 0 END,
  losses=losses+CASE WHEN NEW.result='loss' THEN 1 ELSE 0 END,
  ties=ties+CASE WHEN NEW.result='tie' THEN 1 ELSE 0 END,
  best_streak=MAX(best_streak,CASE WHEN NEW.result='win' THEN streak+1 ELSE 0 END),
  streak=CASE WHEN NEW.result='win' THEN streak+1 ELSE 0 END,
  biggest_pot=MAX(biggest_pot,NEW.payout),
  highest_balance=MAX(highest_balance,NEW.balance),
  total_wagered=total_wagered+NEW.wager,
  updated_at=NEW.completed_at
 WHERE id=NEW.account_id;
END;
