"use client";
import { useState } from "react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { Workspace } from "../src/workspace";
export default function Home(){const [client]=useState(()=>new QueryClient({defaultOptions:{queries:{retry:false,staleTime:15000,refetchOnWindowFocus:false}}}));return <QueryClientProvider client={client}><Workspace/></QueryClientProvider>;}
