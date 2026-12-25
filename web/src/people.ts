export type PersonId = "maya" | "arun";
export type Mood = "speaking" | "listening" | "thinking" | "idle";

/** Where the mouth and eyes are in a photo, in pixels. PhotoFace needs them to move the face. */
export type Landmarks = {
  size: [number, number];
  mouth: { x: number; cornerY: number; middleY: number; halfWidth: number; chinY: number };
  eyes: { x: number; halfWidth: number; cornerY: number; top: number; bottom: number }[];
  head: { x: number; y: number; halfWidth: number; halfHeight: number };
  browY: number;
};

type Person = { name: string; about: string; photo?: { src: string; landmarks: Landmarks } };

// To give someone a real face, add a photo to public/interviewers and its landmarks here.
export const PEOPLE: Record<PersonId, Person> = {
  maya: {
    name: "Maya",
    about: "Woman",
    photo: {
      src: "/interviewers/maya.jpg",
      landmarks: {
        size: [1600, 900],
        mouth: { x: 805, cornerY: 502, middleY: 512, halfWidth: 70, chinY: 618 },
        eyes: [
          { x: 724, halfWidth: 39, cornerY: 352, top: 333, bottom: 359 },
          { x: 888, halfWidth: 42, cornerY: 354, top: 333, bottom: 361 },
        ],
        head: { x: 805, y: 330, halfWidth: 290, halfHeight: 330 },
        browY: 297,
      },
    },
  },
  arun: { name: "Arun", about: "Man" },
};
