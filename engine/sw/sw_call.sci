function sw_call(sw__op, sw__id)
    // Runs one app request. The answer goes to a file, never to the console or to user variables.
    // Scilab functions can see their caller's variables, so everything here has a private prefix, and
    // Scilab functions that the user has replaced with a variable (size = 3) are put back for this call only.
    sw__hid = [];
    for sw__g = sw__guard
        execstr("sw__t = sw__f_type(" + sw__g + ");");
        if sw__t <> 13 & sw__t <> 130 & sw__t <> 11 then
            sw__hid = [sw__hid sw__g];
            execstr(sw__g + " = sw__f_" + sw__g + ";");
        end
    end
    // Not string(), whose result follows the user's format() setting.
    sw__f = "/run/sw/res-" + sw__f_msprintf("%d", sw__id) + ".json";
    [sw__es, sw__en] = lasterror(%f);
    sw__m = mode();
    try
        sw__q = fromJSON("/run/sw/req-" + sw__f_msprintf("%d", sw__id) + ".json", "file");
        sw__r = [];
        execstr("sw__r = sw_" + sw__op + "(sw__q);");
        toJSON(struct("ok", %t, "r", list(sw__r)), sw__f, convertInfAndNaN = %f);
    catch
        toJSON(struct("ok", %f, "error", strcat(lasterror(), ascii(10))), sw__f);
    end
    mode(sw__m);
    if sw__es <> [] then
        execstr("error(sw__en, strcat(sw__es, ascii(10)))", "errcatch");
    else
        lasterror(%t);
    end
    sw_mark("call", sw__f_msprintf("%d", sw__id));
endfunction
