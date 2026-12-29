import { app, HttpRequest, HttpResponseInit } from "@azure/functions";
import { ClassSectionProxy } from "../src/controllers/classSection";

export const classSection = (request: HttpRequest): Promise<HttpResponseInit> =>
  ClassSectionProxy(Object.fromEntries(new URL(request.url).searchParams));

app.http("classSection", {
  methods: ["GET"],
  authLevel: "anonymous",
  handler: classSection,
});
