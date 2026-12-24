import { dispatch } from "./handler.ts";

Deno.serve((request: Request) => dispatch(request, Deno.env.toObject()));
