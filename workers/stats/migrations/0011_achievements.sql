CREATE TABLE achievement_unlocks (
  achievement INTEGER NOT NULL,
  visitor_hash TEXT NOT NULL,
  position INTEGER NOT NULL,
  PRIMARY KEY (achievement, visitor_hash),
  UNIQUE (achievement, position)
) WITHOUT ROWID;
