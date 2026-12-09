import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { Login, Meter } from "../src/ui";
import { api, loginSchema } from "../src/api";
afterEach(()=>{cleanup();vi.unstubAllGlobals();});
describe("portal",()=>{
 it("rejects invalid credentials shape",()=>{expect(loginSchema.safeParse({organization:"",email:"bad",password:""}).success).toBe(false);});
 it("submits login through the supplied action",async()=>{const login=vi.fn().mockResolvedValue(undefined);render(<Login login={login} register={vi.fn()}/>);fireEvent.change(screen.getByLabelText("Email"),{target:{value:"learner@edusphere.test"}});fireEvent.change(screen.getByLabelText("Password"),{target:{value:"demo-password"}});fireEvent.click(screen.getByRole("button",{name:"Sign in"}));await waitFor(()=>expect(login).toHaveBeenCalledWith({organization:"edusphere-demo",email:"learner@edusphere.test",password:"demo-password"}));});
 it("shows server errors",async()=>{const login=vi.fn().mockRejectedValue(new Error("Invalid credentials"));render(<Login login={login} register={vi.fn()}/>);fireEvent.change(screen.getByLabelText("Email"),{target:{value:"learner@edusphere.test"}});fireEvent.change(screen.getByLabelText("Password"),{target:{value:"wrong"}});fireEvent.click(screen.getByRole("button",{name:"Sign in"}));expect((await screen.findByRole("alert")).textContent).toContain("Invalid credentials");});
 it("exposes accessible progress",()=>{render(<Meter value={75}/>);expect(screen.getByRole("progressbar").getAttribute("aria-valuenow")).toBe("75");});
 it("handles failed API responses",async()=>{vi.stubGlobal("fetch",vi.fn().mockResolvedValue(new Response(JSON.stringify({success:false,message:"Lesson is locked"}),{status:403})));await expect(api("/lesson","token")).rejects.toThrow("Lesson is locked");});
});
