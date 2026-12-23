function r = sw_figs(q)
    r = list();
    w = winsid();
    for i = 1:size(w, "*")
        f = sw_handle(w(i));
        r($ + 1) = struct("id", w(i), "name", strsubst(f.figure_name, "%d", msprintf("%d", w(i))));
    end
endfunction
