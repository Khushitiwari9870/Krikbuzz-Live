export interface TeamRoster {
  name: string;
  shortName: string;
  players: string[];
}

export const HOME_TEAM: TeamRoster = {
  name: "Royal Strikers",
  shortName: "RYS",
  players: [
    "Aarav Kapoor",
    "Rohan Deshmukh",
    "Viraj Mehta",
    "Kabir Nair",
    "Dev Malhotra",
    "Arjun Pillai",
    "Yash Chauhan",
    "Ishaan Bhatt",
    "Nikhil Rathore",
    "Aryan Saxena",
    "Omkar Joshi",
  ],
};

export const AWAY_TEAM: TeamRoster = {
  name: "Thunder Titans",
  shortName: "THT",
  players: [
    "Dhruv Shetty",
    "Kunal Verma",
    "Aditya Rane",
    "Mohit Bansal",
    "Raj Kulkarni",
    "Sameer Gaikwad",
    "Farhan Qureshi",
    "Tanmay Iyer",
    "Harsh Vora",
    "Prem Zaveri",
    "Gaurav Tandel",
  ],
};

export const WICKET_TYPES = [
  "bowled",
  "caught",
  "lbw",
  "run out",
  "stumped",
  "caught and bowled",
] as const;
