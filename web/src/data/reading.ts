// 조립 가이드의 글(할 일과 조심할 것)을 펼쳐 두었나. 그림만 보고 알 수 있게 만든 화면이라 접은 것이 기본이다.

import { create } from "zustand";
import { persist } from "zustand/middleware";

interface Reading {
  on: boolean;
}

export const useReading = create<Reading>()(
  persist((): Reading => ({ on: false }), { name: "site.reading" }),
);
