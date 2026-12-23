function sw__o = sw_vars(sw__q)
    sw__o = list();
    sw__n = sw_names();
    for sw__i = 1:size(sw__n, "*")
        if or(sw__n(sw__i) == sw__hid) then continue; end
        execstr("sw__v = " + sw__n(sw__i) + ";");
        sw__o($ + 1) = sw_describe(sw__n(sw__i), sw__v);
    end
    for sw__i = 1:size(sw__hid, "*")
        sw__o($ + 1) = struct("name", sw__hid(sw__i), "type", "hides a Scilab function", "size", list([]), "complex", %f, "preview", "View it in the console");
    end
endfunction
