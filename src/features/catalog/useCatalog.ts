import { useMemo } from "react";
import { useMock } from "../../app/MockStateContext";
import { loadCatalog } from "../../services/api/catalogAdapter";
import { useMockResource } from "../../app/useMockResource";

export function useCatalog() {
  const { state } = useMock();
  const mock = useMemo(
    () => ({ courses: state.courses, topics: state.topics }),
    [state.courses, state.topics],
  );
  return useMockResource(mock, loadCatalog);
}
