function sw__n = sw_names()
    // User variables only: helpers and functions that belong to a library are left out.
    sw__n = [];
    sw__w = who_user(%f);
    for sw__i = 1:size(sw__w, "*")
        if part(sw__w(sw__i), 1:3) == "sw_" | sw__w(sw__i) == "swlib" then
            continue
        end
        if or(evstr("type(" + sw__w(sw__i) + ")") == [11 13 130]) then
            if whereis(sw__w(sw__i)) <> [] then
                continue
            end
        end
        sw__n($ + 1) = sw__w(sw__i);
    end
endfunction
