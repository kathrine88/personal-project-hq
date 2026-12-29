import {createClient} from 'https://esm.sh/@supabase/supabase-js@2.57.0';
import {createHandler} from './handler.mjs';
Deno.serve(createHandler(createClient,key=>Deno.env.get(key)));
