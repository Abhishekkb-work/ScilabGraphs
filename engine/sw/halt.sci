function halt(msg)
    // Same contract as Scilab's halt(), but the app shows the message and waits for Enter.
    [lhs, rhs] = argn(0);
    if rhs < 1 then
        msg = "halt";
    end
    if type(msg) <> 10 then
        error(msprintf(_("%s: Wrong type for input argument #%d: String expected.\n"), "halt", 1));
    end
    input(msg(1), "string");
endfunction
