function u = sw_uids(h)
    u = [];
    for i = 1:size(h, "*")
        u($ + 1) = msprintf("%d", h(i).uid);
    end
endfunction
