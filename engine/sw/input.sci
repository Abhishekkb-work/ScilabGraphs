function x = input(msg, flag)
    // Same contract as Scilab's input(), but the prompt is sent to the app.
    // A pending sw_state() line may already be queued, so it is skipped.
    [lhs, rhs] = argn(0);
    if rhs < 1 then
        error(msprintf(_("%s: Wrong number of input arguments: %d to %d expected.\n"), "input", 1, 2));
    end
    if type(msg) <> 10 then
        error(msprintf(_("%s: Wrong type for input argument #%d: String expected.\n"), "input", 1));
    end
    if size(msg, "*") <> 1 then
        error(msprintf(_("%s: Wrong size for input argument #%d: string expected.\n"), "input", 1));
    end
    if rhs == 2 then
        if type(flag) <> 10 | and(flag <> ["s" "string"]) then
            error(msprintf(_("%s: Wrong value for input argument #%d: ''%s'' value expected.\n"), "input", 2, "string"));
        end
    end
    while %t
        sw_mark("input", strsubst(strsubst(msg, ascii(7), ""), ascii(27), ""));
        sw__a = read(%io(1), 1, 1, "(a)");
        while strindex(sw__a, "sw_state(") == 1
            sw__a = read(%io(1), 1, 1, "(a)");
        end
        if rhs == 2 then
            x = sw__a;
            return
        end
        if stripblanks(sw__a) == "" then
            sw__a = "[]";
        end
        if execstr("x=" + sw__a, "errcatch") == 0 then
            return
        end
        mprintf("%s\n", lasterror());
    end
endfunction
