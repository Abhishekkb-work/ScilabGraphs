function close(h)
    // Scilab's own close(), plus "close all", which many people type out of habit from other tools.
    if argn(2) < 1 then
        guilib.close();
    elseif type(h) == 10 & size(h, "*") == 1 & h(1) == "all" then
        for w = winsid()
            delete(scf(w));
        end
    else
        guilib.close(h);
    end
endfunction
