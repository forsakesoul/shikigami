-- One row a day: its sums as JSON, such as {"computers": 12, "country:JP": 4}. See worker.ts.
create table if not exists days(day text primary key, n text not null) without rowid;
-- The same for the visits of the website, such as {"visits": 40, "click:copy-top": 3}. See site.ts.
create table if not exists site(day text primary key, n text not null) without rowid;
