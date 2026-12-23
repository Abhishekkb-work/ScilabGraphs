function r = sw_check(q)
    // Asks Scilab's own parser whether code is complete, without running it.
    // Wrapping it in a function also avoids a crash in Scilab 2026.1.0, where bare code such as "b = )" ends the engine.
    funcprot(0);
    ok = execstr(["function sw__c()"; mgetl(q.path); "endfunction"], "errcatch") == 0;
    r = struct("complete", ok, "message", "");
    if ~ok then
        r.message = strcat(lasterror(), ascii(10));
    end
endfunction
