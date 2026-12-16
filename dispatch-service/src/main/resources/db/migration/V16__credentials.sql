-- Password and Google sign-in. Keyed by phone, like the account itself: PhoneDirectory still decides the role.
-- username and email are stored in lower case; either may be typed instead of the phone at sign-in.
CREATE TABLE credentials (
    phone         text PRIMARY KEY,
    username      text UNIQUE,
    email         text UNIQUE,
    password_hash text,
    google_sub    text UNIQUE
);
