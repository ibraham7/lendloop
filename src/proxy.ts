import { clerkMiddleware } from "@clerk/nextjs/server";

// Makes the Clerk session available to the app. It does not gate routes:
// /app redirects signed-out visitors in its layout, and the real access
// control is enforced in every Convex function.
export default clerkMiddleware();

export const config = {
  matcher: [
    "/((?!_next|[^?]*\\.(?:html?|css|js(?!on)|jpe?g|webp|png|gif|svg|ttf|woff2?|ico|csv|docx?|xlsx?|zip|webmanifest)).*)",
    "/(api|trpc)(.*)",
  ],
};
