function r = sw_warm(q)
    // Loads graphics and Xcos code early so the first real plot is quick. Leaves nothing open.
    r = %t;
    if winsid() == [] then
        f = figure("visible", "off", "figure_id", 999999);
        plot(1:2);
        xs2svg(f, "/run/sw/warm.svg");
        delete(f);
    end
endfunction
