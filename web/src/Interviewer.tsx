import type { RefObject } from "react";
import Drawing from "./Drawing";
import PhotoFace from "./PhotoFace";
import { type Mood, PEOPLE, type PersonId } from "./people";

type Props = {
  person: PersonId;
  mood: Mood;
  lips: RefObject<number | null>; // loudness of the voice from 0 to 1, or null if it is unknown
};

export default function Interviewer({ person, mood, lips }: Props) {
  const { photo, name } = PEOPLE[person];
  return photo ? (
    <PhotoFace src={photo.src} landmarks={photo.landmarks} name={name} mood={mood} lips={lips} />
  ) : (
    <Drawing mood={mood} lips={lips} />
  );
}
